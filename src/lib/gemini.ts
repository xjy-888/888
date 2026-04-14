import { GoogleGenAI, Type } from "@google/genai";
import { WordInfo } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function processWords(input: string | { mimeType: string; data: string }): Promise<WordInfo[]> {
  const isImage = typeof input !== "string";
  
  const prompt = `
    你是一个专业的英语老师，擅长为初中生讲解单词。
    ${isImage ? "请识别图片中的英语单词，并处理这些单词。" : "请处理以下单词列表：\n" + input}

    要求：
    1. 逐一翻译每个单词。
    2. 为每个单词设置一个适合初中生理解的情景（如校园生活、家庭、爱好、友谊等）。
    3. 根据情景造一个简单的英文句子，并提供对应的中文翻译。
    4. 如果单词有音标，请提供。

    输出格式必须是JSON对象，包含一个名为 "words" 的数组。
  `;

  const contents = isImage 
    ? { parts: [{ text: prompt }, { inlineData: input }] }
    : prompt;

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: contents,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          words: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                word: { type: Type.STRING },
                phonetic: { type: Type.STRING },
                translation: { type: Type.STRING },
                exampleSentence: { type: Type.STRING },
                chineseSentence: { type: Type.STRING },
                scenario: { type: Type.STRING },
              },
              required: ["word", "translation", "exampleSentence", "chineseSentence", "scenario"],
            },
          },
        },
        required: ["words"],
      },
    },
  });

  try {
    const result = JSON.parse(response.text);
    return result.words.map((w: any) => ({
      ...w,
      id: Math.random().toString(36).substring(2, 9),
      status: "unmastered",
      addedAt: Date.now(),
    }));
  } catch (error) {
    console.error("Failed to parse Gemini response:", error);
    throw new Error("解析AI返回结果失败");
  }
}
