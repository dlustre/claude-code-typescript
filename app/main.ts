import OpenAI from "openai";
import type { ChatCompletionTool } from "openai/resources";
import * as fs from "fs";

const READ_TOOL: ChatCompletionTool = {
  type: "function",
  function: {
    name: "Read",
    description: "Read and return the contents of a file",
    parameters: {
      type: "object",
      properties: {
        file_path: {
          type: "string",
          description: "The path to the file to read",
        },
      },
      required: ["file_path"],
    },
  },
};

function read(filePath: string) {
  return fs.readFileSync(filePath).toString();
}

function tryJSONParse(jsonString: string) {
  try {
    return JSON.parse(jsonString);
  } catch (error) {
    console.error("Failed JSON parse");
    throw error;
  }
}

async function main() {
  const [, , flag, prompt] = process.argv;
  const apiKey = process.env.OPENROUTER_API_KEY;
  const baseURL =
    process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1";

  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not set");
  }
  if (flag !== "-p" || !prompt) {
    throw new Error("error: -p flag is required");
  }

  const client = new OpenAI({
    apiKey,
    baseURL,
  });

  const response = await client.chat.completions.create({
    model: "anthropic/claude-haiku-4.5",
    messages: [{ role: "user", content: prompt }],
    tools: [READ_TOOL],
  });

  if (!response.choices || response.choices.length === 0) {
    throw new Error("no choices in response");
  }

  const toolCall = response.choices[0].message.tool_calls?.[0];

  if (toolCall?.type === "function") {
    if (toolCall.function.name === "Read") {
      const args = tryJSONParse(toolCall.function.arguments);
      const filePath = args.file_path;

      if (typeof filePath !== "string") {
        throw new Error("Expected a string for file_path");
      }

      console.log(read(filePath));
      return;
    }
  }

  console.log(response.choices[0].message.content);
}

main();
