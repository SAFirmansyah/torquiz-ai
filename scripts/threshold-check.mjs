import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import { readFile } from "node:fs/promises";
import { GoogleGenAI } from "@google/genai";
import { extractPdfText } from "../lib/pdf.ts";
import { chunkPages } from "../lib/chunking.ts";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const pdf = await extractPdfText(new Uint8Array(await readFile("public/sample-material.pdf")));
const chunks = chunkPages(pdf.pages);
const questions = [
  "What is this material about?",
  "How does attention work in a transformer?",
  "What is retrieval-augmented generation?",
  "Who won the 1998 FIFA World Cup final and what was the score?",
  "What is the capital of France?",
  "How do I bake sourdough bread?",
];

async function embed(texts) {
  const res = await ai.models.embedContent({
    model: "gemini-embedding-2",
    contents: texts.map((text) => ({ parts: [{ text }] })),
  });
  return res.embeddings.map((e) => e.values);
}

const [chunkVectors, questionVectors] = await Promise.all([embed(chunks.map((c) => c.text)), embed(questions)]);

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

console.log("chunks:", chunks.length);
for (let q = 0; q < questions.length; q++) {
  const scores = chunkVectors.map((v) => cosine(questionVectors[q], v));
  console.log(Math.max(...scores).toFixed(3), "|", questions[q]);
}
