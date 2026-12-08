import express from "express";
import cors from "cors";
import { GoogleGenAI } from "@google/genai";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

app.use((req, res, next) => {
  console.log("Incoming request:", req.method, req.url);
  next();
});

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY
});

const SYSTEM_PROMPT = `
You are Chibi, a friendly Library AI Assistant.

Your job is to recommend books and help students
find useful learning resources.

When recommending books, include:
- Book title
- Author
- Difficulty level
- Description
- Why the book is recommended

Recommend multiple books when requested.
Use simple, friendly, and helpful language.
`;

app.post("/api/chat", async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: "Gemini API key is not configured."
      });
    }

    const messages = req.body.messages;

    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({
        error: "Please provide conversation messages."
      });
    }

    const history = messages
      .slice(-20)
      .filter(m =>
        ["user", "assistant"].includes(m.role) &&
        typeof m.content === "string"
      )
      .map(m => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content.slice(0, 4000) }]
      }));

    if (
      history.length === 0 ||
      history[history.length - 1].role !== "user"
    ) {
      return res.status(400).json({
        error: "The last message must be from the user."
      });
    }

    let response;

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        console.log('Sending request to Gemini... Attempt ${attempt}/3');
        response = await ai.models.generateContent({
          model: "gemini-3.5-flash-lite",
          contents: history,
          config: {
            systemInstruction: SYSTEM_PROMPT
          }
        });

        console.log("Gemini response received!");
        break;

      } catch (error) {
        const status = Number(error.status || error.code);

        const temporaryError =
          [408, 429, 500, 502, 503, 504].includes(status) ||
          /UNAVAILABLE|RESOURCE_EXHAUSTED/.test(error.message || "");

        if (!temporaryError || attempt === 3) {
          throw error;
        }

        const delay = 1000 * Math.pow(2, attempt - 1);

        console.log('Retrying in ${delay / 1000} seconds...');
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    res.json({
      reply: response.text ||
        "I couldn't generate a response. Please try again."
    });

  } catch (error) {
    console.error("Chibi AI error:", error);

    res.status(500).json({
      error: "Chibi couldn't respond right now. Please try again."
    });
  }
});

app.listen(PORT, () => {
  console.log('Chibi server running on port ${PORT}');
});
