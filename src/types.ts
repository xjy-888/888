export interface WordInfo {
  id: string;
  word: string;
  phonetic?: string;
  translation: string;
  exampleSentence: string;
  chineseSentence: string;
  scenario: string;
  status: "mastered" | "unmastered";
  addedAt: number;
}

export interface WordListResponse {
  words: WordInfo[];
}
