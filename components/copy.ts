import type { Language } from "@/types";
import { ApiRequestError } from "./api";

const en = {
  tagline: "Turn any document into a tutor that quizzes you.",
  uploadTitle: "Add your material",
  uploadHint:
    "Upload a document or paste your notes. We split it into topics you can practise.",
  tabFile: "Upload document",
  tabText: "Paste text",
  dropTitle: "Drag & drop a document here",
  dropHint: "PDF, DOCX, DOC, TXT, MD, CSV, JSON and other text files",
  chooseFile: "Choose file",
  removeFile: "Remove",
  pasteLabel: "Paste your notes or an article",
  pastePlaceholder: "Paste text here…",
  languageLabel: "Language",
  materialRequired: "Add a document or paste some text first.",
  fileTooLarge: "That file is too large. Please upload a document under 4 MB.",
  trySample: "Try the sample PDF",
  submitMaterial: "Build my topics",
  uploading: "Reading and organising your material…",
  unreadable:
    "We couldn't read this as text. Try a text-based PDF, DOCX/DOC, TXT/MD file, or paste your notes instead.",
  rateLimited: "Too many requests right now. Wait a minute, then try again.",
  genericError: "Something went wrong. Please try again.",
  networkError: "Couldn't reach the server. Check your connection and try again.",
  noMaterial: "Add material first.",
  topicsTitle: "Topics",
  topicsEmpty: "No topics yet.",
  pickTopic: "Pick a topic above to start a question.",
  startTopic: "Start",
  weakTitle: "Weak topics",
  weakHint: "Topic statuses update after every answer.",
  practiseWeak: "Practise my weak topics",
  noWeak: "No weak topics yet.",
  attempts: "attempts",
  questionTitle: "Question",
  generatingQuestion: "Writing a question…",
  questionError: "Could not create a question.",
  retry: "Try again",
  weakModeBadge: "Weak practice",
  answerLabel: "Your answer",
  answerPlaceholder: "Explain it in your own words…",
  submitAnswer: "Submit answer",
  marking: "Marking…",
  record: "Record",
  stop: "Stop",
  recording: "Recording…",
  transcribing: "Transcribing…",
  micDenied: "Microphone access was denied. You can still type your answer.",
  transcriptionFailed: "Transcription failed. Type your answer instead.",
  voiceHint: "Speak your answer, then edit the transcript before submitting.",
  feedbackTitle: "Feedback",
  score: "Score",
  whatWasRight: "What was right",
  whatWasMissing: "What was missing",
  citation: "Source",
  nextQuestion: "Next question",
  askTitle: "Ask about your material",
  askPlaceholder: "e.g. What does the document say about…?",
  ask: "Ask",
  asking: "Thinking…",
  askError: "Could not answer that.",
  deleteMaterial: "Delete material",
  confirmDelete: "Delete everything?",
  cancel: "Cancel",
  delete: "Delete",
  deleting: "Deleting…",
  pages: "pages",
  chunks: "chunks",
  page: "Page",
  section: "Section",
  notCovered: "This isn't covered in your uploaded material.",
  statusUnseen: "Unseen",
  statusOk: "OK",
  statusWeak: "Weak",
};

export type Copy = { [K in keyof typeof en]: string };

const id: Copy = {
  tagline: "Ubah dokumen apa pun menjadi tutor yang mengujimu.",
  uploadTitle: "Tambahkan materimu",
  uploadHint:
    "Unggah dokumen atau tempel catatanmu. Kami membaginya menjadi topik yang bisa kamu latih.",
  tabFile: "Unggah dokumen",
  tabText: "Tempel teks",
  dropTitle: "Tarik & lepas dokumen di sini",
  dropHint: "PDF, DOCX, DOC, TXT, MD, CSV, JSON dan file teks lainnya",
  chooseFile: "Pilih file",
  removeFile: "Hapus",
  pasteLabel: "Tempel catatan atau artikel",
  pastePlaceholder: "Tempel teks di sini…",
  languageLabel: "Bahasa",
  materialRequired: "Tambahkan dokumen atau tempel teks dulu.",
  fileTooLarge: "File itu terlalu besar. Unggah dokumen di bawah 4 MB.",
  trySample: "Coba PDF contoh",
  submitMaterial: "Buat topik saya",
  uploading: "Membaca dan mengorganisasi materimu…",
  unreadable:
    "Kami tidak bisa membacanya sebagai teks. Coba PDF berbasis teks, file DOCX/DOC, TXT/MD, atau tempel catatanmu.",
  rateLimited: "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.",
  genericError: "Terjadi kesalahan. Coba lagi.",
  networkError: "Tidak bisa menghubungi server. Periksa koneksimu dan coba lagi.",
  noMaterial: "Tambahkan materi dulu.",
  topicsTitle: "Topik",
  topicsEmpty: "Belum ada topik.",
  pickTopic: "Pilih topik di atas untuk memulai pertanyaan.",
  startTopic: "Mulai",
  weakTitle: "Topik lemah",
  weakHint: "Status topik diperbarui setelah setiap jawaban.",
  practiseWeak: "Latih topik lemah saya",
  noWeak: "Belum ada topik lemah.",
  attempts: "percobaan",
  questionTitle: "Pertanyaan",
  generatingQuestion: "Menulis pertanyaan…",
  questionError: "Tidak bisa membuat pertanyaan.",
  retry: "Coba lagi",
  weakModeBadge: "Latihan topik lemah",
  answerLabel: "Jawabanmu",
  answerPlaceholder: "Jelaskan dengan kata-katamu sendiri…",
  submitAnswer: "Kirim jawaban",
  marking: "Menilai…",
  record: "Rekam",
  stop: "Berhenti",
  recording: "Merekam…",
  transcribing: "Mentranskripsi…",
  micDenied: "Akses mikrofon ditolak. Kamu tetap bisa mengetik jawaban.",
  transcriptionFailed: "Transkripsi gagal. Ketik jawabanmu saja.",
  voiceHint: "Ucapkan jawabanmu, lalu sunting transkrip sebelum mengirim.",
  feedbackTitle: "Umpan balik",
  score: "Skor",
  whatWasRight: "Yang sudah benar",
  whatWasMissing: "Yang kurang",
  citation: "Sumber",
  nextQuestion: "Pertanyaan berikutnya",
  askTitle: "Tanya tentang materimu",
  askPlaceholder: "mis. Apa kata dokumen tentang…?",
  ask: "Tanya",
  asking: "Berpikir…",
  askError: "Tidak bisa menjawab itu.",
  deleteMaterial: "Hapus materi",
  confirmDelete: "Hapus semuanya?",
  cancel: "Batal",
  delete: "Hapus",
  deleting: "Menghapus…",
  pages: "halaman",
  chunks: "potongan",
  page: "Halaman",
  section: "Bagian",
  notCovered: "Ini tidak tercakup dalam materimu.",
  statusUnseen: "Belum",
  statusOk: "Baik",
  statusWeak: "Lemah",
};

export const COPY: Record<Language, Copy> = { en, id };

/** Map a thrown API error to a learner-friendly, localized message. */
export function errorMessage(error: unknown, copy: Copy): string {
  if (error instanceof ApiRequestError) {
    switch (error.code) {
      case "rate_limited":
        return copy.rateLimited;
      case "unreadable":
        return copy.unreadable;
      case "no_material":
        return copy.noMaterial;
      case "no_weak_topics":
        return copy.noWeak;
      case "transcription_failed":
        return copy.transcriptionFailed;
      case "network":
        return copy.networkError;
    }
  }
  return copy.genericError;
}
