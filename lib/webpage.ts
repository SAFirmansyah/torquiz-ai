import { Readability } from "@mozilla/readability";
import type { LookupAddress } from "node:dns";
import { resolve4, resolve6 } from "node:dns/promises";
import { isIP } from "node:net";
import { request as httpRequest, type RequestOptions } from "node:http";
import { request as httpsRequest } from "node:https";
import { JSDOM } from "jsdom";

const MAX_HTML_BYTES = 2 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 5;

export class WebpageExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WebpageExtractionError";
  }
}

interface PageResponse {
  status: number;
  headers: import("node:http").IncomingHttpHeaders;
  body: Buffer;
}

function isPublicIpv4(address: string): boolean {
  if (isIP(address) !== 4) return false;
  const [a, b] = address.split(".").map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51) ||
    (a === 203 && b === 0) ||
    a >= 224
  );
}

function isPublicIpv6(address: string): boolean {
  if (isIP(address) !== 6 || address.includes(".")) return false;
  const [left, right = ""] = address.toLowerCase().split("::");
  const leftGroups = left ? left.split(":") : [];
  const rightGroups = right ? right.split(":") : [];
  const groups = [
    ...leftGroups,
    ...Array(8 - leftGroups.length - rightGroups.length).fill("0"),
    ...rightGroups,
  ];
  const first = Number.parseInt(groups[0] ?? "", 16);
  const second = Number.parseInt(groups[1] ?? "", 16);
  return (
    first >= 0x2000 &&
    first <= 0x3fff &&
    !(first === 0x2001 && (second === 0 || second === 0x0db8)) &&
    first !== 0x2002
  );
}

function isPublicAddress(address: string): boolean {
  return isIP(address) === 4
    ? isPublicIpv4(address)
    : isPublicIpv6(address);
}

async function validateAndResolve(url: URL): Promise<LookupAddress> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new WebpageExtractionError("Only HTTP and HTTPS URLs are supported.");
  }
  if (url.username || url.password || url.port) {
    throw new WebpageExtractionError("Credentials and custom ports are not supported.");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".test") ||
    hostname.endsWith(".invalid") ||
    hostname.endsWith(".example")
  ) {
    throw new WebpageExtractionError("The address is not publicly reachable.");
  }

  const family = isIP(hostname);
  if (family) {
    if (!isPublicAddress(hostname)) {
      throw new WebpageExtractionError("The address is not publicly reachable.");
    }
    return { address: hostname, family };
  }

  const [ipv4, ipv6] = await Promise.all([
    resolve4(hostname).catch(() => []),
    resolve6(hostname).catch(() => []),
  ]);
  const addresses: LookupAddress[] = [
    ...ipv4.map((address) => ({ address, family: 4 })),
    ...ipv6.map((address) => ({ address, family: 6 })),
  ];
  if (
    addresses.length === 0 ||
    addresses.some(({ address }) => !isPublicAddress(address))
  ) {
    throw new WebpageExtractionError("The address is not publicly reachable.");
  }
  return addresses[0];
}

async function requestPage(
  url: URL,
  address: LookupAddress,
): Promise<PageResponse> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      request?.destroy(new Error("Request timed out."));
    }, REQUEST_TIMEOUT_MS);

    const finish = (error?: Error, response?: PageResponse) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else if (response) resolve(response);
      else reject(new Error("The page request returned no response."));
    };

    const options: RequestOptions = {
      agent: false,
      method: "GET",
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "Accept-Encoding": "identity",
        "User-Agent": "TorquizAI/1.0 (article text extraction)",
      },
      lookup: (_hostname, lookupOptions, callback) => {
        if (lookupOptions.all) {
          callback(null, [address]);
        } else {
          callback(null, address.address, address.family);
        }
      },
    };

    const onResponse = (response: import("node:http").IncomingMessage) => {
      const status = response.statusCode ?? 0;
      const contentLength = Number(response.headers["content-length"]);
      if (Number.isFinite(contentLength) && contentLength > MAX_HTML_BYTES) {
        response.destroy();
        finish(new Error("The page is too large."));
        return;
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;
      response.on("data", (chunk: Buffer | string) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += buffer.byteLength;
        if (totalBytes > MAX_HTML_BYTES) {
          response.destroy(new Error("The page is too large."));
          return;
        }
        chunks.push(buffer);
      });
      response.on("end", () => {
        finish(undefined, {
          status,
          headers: response.headers,
          body: Buffer.concat(chunks),
        });
      });
      response.on("error", (error) => finish(error));
      response.on("aborted", () => finish(new Error("The page response was interrupted.")));
    };

    const request = url.protocol === "https:"
      ? httpsRequest(url, options, onResponse)
      : httpRequest(url, options, onResponse);
    request.on("error", (error) => finish(error));
    request.end();
  });
}

async function fetchHtml(initialUrl: URL): Promise<{ url: URL; html: string }> {
  let url = initialUrl;

  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
    const address = await validateAndResolve(url);
    const response = await requestPage(url, address);

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.location;
      if (!location || redirectCount === MAX_REDIRECTS) {
        throw new WebpageExtractionError("The page could not be reached.");
      }
      url = new URL(location, url);
      continue;
    }
    if (response.status < 200 || response.status >= 300) {
      throw new WebpageExtractionError("The page could not be reached.");
    }

    const contentType = response.headers["content-type"]?.toLowerCase() ?? "";
    if (
      !contentType.includes("text/html") &&
      !contentType.includes("application/xhtml+xml")
    ) {
      throw new WebpageExtractionError("The address did not return an HTML page.");
    }
    const contentEncoding = response.headers["content-encoding"];
    if (contentEncoding && contentEncoding.toLowerCase() !== "identity") {
      throw new WebpageExtractionError("The page used an unsupported encoding.");
    }

    return { url, html: response.body.toString("utf8") };
  }

  throw new WebpageExtractionError("Too many redirects.");
}

export function parseReadableArticle(html: string, pageUrl: string): string {
  const dom = new JSDOM(html, { url: pageUrl });
  const article = new Readability(dom.window.document).parse();
  const text = article?.textContent?.replace(/\s+/g, " ").trim() ?? "";
  const meaningfulCharacters = (text.match(/[\p{L}\p{N}]/gu) ?? []).length;

  if (!article || meaningfulCharacters < 50) {
    throw new WebpageExtractionError("No readable article text was found.");
  }

  return [article.title?.trim(), text].filter(Boolean).join("\n\n");
}

export async function extractWebpageText(input: string): Promise<string> {
  let initialUrl: URL;
  try {
    initialUrl = new URL(input);
  } catch {
    throw new WebpageExtractionError("The URL is invalid.");
  }

  const { url, html } = await fetchHtml(initialUrl);
  return parseReadableArticle(html, url.href);
}
