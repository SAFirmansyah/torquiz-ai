import { GoogleGenAI } from "@google/genai";
import Groq from "groq-sdk";
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

const gemini = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

async function testGemini() {
  const res = await gemini.models.generateContent({
    model: "gemini-3.5-flash-lite",
    contents: "Say hello in one short sentence.",
  });
  console.log("Gemini generation OK:", res.text);
}

async function testEmbedding() {
  const res = await gemini.models.embedContent({
    model: "gemini-embedding-2",
    contents: "test sentence for embedding",
  });
  console.log("Gemini embedding OK, vector length:", res.embeddings[0].values.length);
}

testGemini().catch((e) => console.error("Gemini generation FAILED:", e.message));
testEmbedding().catch((e) => console.error("Gemini embedding FAILED:", e.message));

import { Redis } from "@upstash/redis";

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

await redis.set("test-key", "hello from torquiz");
const value = await redis.get("test-key");
console.log("Upstash OK:", value);