import type { Language } from "@/types";
import { ApiRequestError } from "./api";

const en = {
  tagline: "Turn any document into a tutor that quizzes you.",
  themeLabel: "Theme",
  toggleTheme: "Toggle light/dark mode",
  uploadTitle: "Add your material",
  materialNameLabel: "Name this material (optional)",
  materialNamePlaceholder: "e.g. Biology chapter 3",
  uploadHint:
    "Upload a document, paste your notes, or add a web page. We split it into topics you can practise.",
  tabFile: "Upload document",
  tabText: "Paste text",
  tabUrl: "Web page",
  dropTitle: "Drag & drop a document or photos here",
  dropHint:
    "PDF, DOCX, DOC, text files, or up to 10 JPEG/PNG photos (20 MB each, 50 MB total; photos are optimized before upload)",
  chooseFile: "Add Files",
  removeFile: "Remove",
  multipleImagesOnly: "Choose one document or multiple JPEG/PNG images.",
  tooManyFiles: "Upload no more than 10 files at a time.",
  pasteLabel: "Paste your notes or an article",
  pastePlaceholder: "Paste text here…",
  urlLabel: "Web page URL",
  urlPlaceholder: "https://example.com/article",
  invalidUrl: "Enter a valid HTTP or HTTPS web page URL.",
  urlUnreadable:
    "Couldn't read that page. Try pasting the text directly.",
  sourceUrl: "Web page",
  sourceImage: "Photo notes",
  languageLabel: "Language",
  materialRequired: "Add a document, paste text, or enter a web page URL first.",
  fileTooLarge: "Documents must be 4 MB or smaller.",
  photoSizeLimit: "Photos can be up to 20 MB each and 50 MB total.",
  photoCompressionFailed:
    "Couldn't prepare these photos to fit the upload limit. Try fewer or smaller photos.",
  preparingPhotos: "Preparing photos…",
  imageUnreadable:
    "Couldn't read these images clearly. Try clearer photos or paste your notes.",
  skippedImages:
    "Couldn't read photo(s) {indexes} clearly; continuing with the readable photos.",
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
  pickTopic: "Choose a topic tab to start practising.",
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
  nextQuestion: "Generate another set",
  askTitle: "Ask about your material",
  askPlaceholder: "e.g. What does the document say about…?",
  ask: "Ask",
  asking: "Thinking…",
  askError: "Could not answer that.",
  materialsTitle: "Your materials",
  addAnotherMaterial: "Add another material",
  loadingMaterials: "Loading your materials…",
  loadingMaterial: "Opening material…",
  switchMaterial: "Switch material",
  confirmDelete: "Delete this material and its quiz history?",
  deleteMaterial: "Delete material",
  emptyMaterials: "No materials yet.",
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
  themeLabel: "Tema",
  toggleTheme: "Ganti mode terang/gelap",
  uploadTitle: "Tambahkan materimu",
  materialNameLabel: "Beri nama materi ini (opsional)",
  materialNamePlaceholder: "mis. Bab 3 biologi",
  uploadHint:
    "Unggah dokumen, tempel catatan, atau tambahkan halaman web. Kami membaginya menjadi topik yang bisa kamu latih.",
  tabFile: "Unggah dokumen",
  tabText: "Tempel teks",
  tabUrl: "Halaman web",
  dropTitle: "Tarik & lepas dokumen atau foto di sini",
  dropHint:
    "PDF, DOCX, DOC, file teks, atau maksimal 10 foto JPEG/PNG (20 MB per foto, total 50 MB; foto dioptimalkan sebelum diunggah)",
  chooseFile: "Tambah file",
  removeFile: "Hapus",
  multipleImagesOnly: "Pilih satu dokumen atau beberapa gambar JPEG/PNG.",
  tooManyFiles: "Unggah maksimal 10 file sekaligus.",
  pasteLabel: "Tempel catatan atau artikel",
  pastePlaceholder: "Tempel teks di sini…",
  urlLabel: "URL halaman web",
  urlPlaceholder: "https://contoh.com/artikel",
  invalidUrl: "Masukkan URL halaman web HTTP atau HTTPS yang valid.",
  urlUnreadable:
    "Halaman itu tidak dapat dibaca. Coba tempel teksnya secara langsung.",
  sourceUrl: "Halaman web",
  sourceImage: "Catatan foto",
  languageLabel: "Bahasa",
  materialRequired: "Tambahkan dokumen, tempel teks, atau masukkan URL halaman web dulu.",
  fileTooLarge: "Ukuran dokumen maksimal 4 MB.",
  photoSizeLimit: "Foto maksimal 20 MB per foto dan total 50 MB.",
  photoCompressionFailed:
    "Foto tidak dapat disiapkan agar muat. Coba lebih sedikit foto atau ukuran yang lebih kecil.",
  preparingPhotos: "Menyiapkan foto…",
  imageUnreadable:
    "Gambar tidak dapat dibaca dengan jelas. Coba foto yang lebih jelas atau tempel catatanmu.",
  skippedImages:
    "Foto {indexes} tidak dapat dibaca dengan jelas; melanjutkan dengan foto yang terbaca.",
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
  pickTopic: "Pilih tab topik untuk mulai berlatih.",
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
  nextQuestion: "Buat kumpulan pertanyaan berikutnya",
  askTitle: "Tanya tentang materimu",
  askPlaceholder: "mis. Apa kata dokumen tentang…?",
  ask: "Tanya",
  asking: "Berpikir…",
  askError: "Tidak bisa menjawab itu.",
  materialsTitle: "Materimu",
  addAnotherMaterial: "Tambah materi lain",
  loadingMaterials: "Memuat materimu…",
  loadingMaterial: "Membuka materi…",
  switchMaterial: "Ganti materi",
  confirmDelete: "Hapus materi ini beserta riwayat kuisnya?",
  deleteMaterial: "Hapus materi",
  emptyMaterials: "Belum ada materi.",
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
      case "url_unreadable":
        return copy.urlUnreadable;
      case "image_unreadable":
        return copy.imageUnreadable;
      case "file_too_large":
        return copy.fileTooLarge;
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
