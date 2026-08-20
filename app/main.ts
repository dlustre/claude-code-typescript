import OpenAI from "openai";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources";
import * as fs from "fs";
import * as child_process from "child_process";

const READ = "Read";
const READ_TOOL = {
  type: "function",
  function: {
    name: READ,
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
} satisfies ChatCompletionTool;

const WRITE = "Write";
const WRITE_TOOL = {
  type: "function",
  function: {
    name: WRITE,
    description: "Write content to a file",
    parameters: {
      type: "object",
      required: ["file_path", "content"],
      properties: {
        file_path: {
          type: "string",
          description: "The path of the file to write to",
        },
        content: {
          type: "string",
          description: "The content to write to the file",
        },
      },
    },
  },
} satisfies ChatCompletionTool;

const BASH = "Bash";
const BASH_TOOL = {
  type: "function",
  function: {
    name: BASH,
    description: "Execute a shell command",
    parameters: {
      type: "object",
      required: ["command"],
      properties: {
        command: {
          type: "string",
          description: "The command to execute",
        },
      },
    },
  },
} satisfies ChatCompletionTool;

const toolFunctions: Record<string, Function> = {
  [READ]: ({ file_path }: { file_path: string }) => {
    return fs.readFileSync(file_path, { encoding: "utf-8" });
  },
  [WRITE]: ({ file_path, content }: { file_path: string; content: string }) => {
    fs.writeFileSync(file_path, content);
    return "Created the file";
  },
  [BASH]: ({ command }: { command: string }) => {
    try {
      return child_process.execSync(command, { encoding: "utf-8" });
    } catch (error) {
      if (!(error instanceof Error)) {
        throw error;
      }

      if ("stderr" in error) {
        return error.stderr;
      }
    }
  },
};

function tryJSONParse(jsonString: string) {
  try {
    const result: unknown = JSON.parse(jsonString);

    if (typeof result !== "object" || !result) {
      throw new Error("Expected to parse a JSON object");
    }

    return result;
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

  const messages: ChatCompletionMessageParam[] = [
    { role: "user", content: prompt },
  ];

  async function agentLoop() {
    while (true) {
      const response = await client.chat.completions.create({
        model: "anthropic/claude-haiku-4.5",
        messages,
        tools: [READ_TOOL, WRITE_TOOL, BASH_TOOL],
      });

      const [firstChoice] = response.choices;

      if (!firstChoice) {
        throw new Error("no choices in response");
      }

      messages.push(firstChoice.message);

      const toolCalls = firstChoice.message.tool_calls ?? [];

      if (toolCalls.length === 0) {
        console.error(`messages:\n${JSON.stringify(messages, null, 2)}`);
        console.log(firstChoice.message.content);
        return;
      }

      for (const toolCall of toolCalls) {
        if (toolCall.type !== "function") {
          throw new Error("Unexpected tool type");
        }

        const toolName = toolCall.function.name;
        const toolArgs = tryJSONParse(toolCall.function.arguments);
        const result = toolFunctions[toolName]?.(toolArgs);

        console.error(`'${toolName}' result: ${result}`);

        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: result,
        });
      }
    }
  }

  agentLoop();
}

main();
