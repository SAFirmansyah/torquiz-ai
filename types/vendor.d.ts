declare module "mammoth" {
  interface ExtractResult {
    value: string;
    messages: unknown[];
  }
  const mammoth: {
    extractRawText(input: { buffer: Buffer }): Promise<ExtractResult>;
  };
  export default mammoth;
}

declare module "word-extractor" {
  interface WordDocument {
    getBody(): string;
  }
  class WordExtractor {
    extract(input: Buffer | string): Promise<WordDocument>;
  }
  export = WordExtractor;
}
