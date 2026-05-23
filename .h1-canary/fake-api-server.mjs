import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const runDir = process.argv[2];
if (!runDir) {
  throw new Error("Usage: node .h1-canary/fake-api-server.mjs <run-dir>");
}

mkdirSync(runDir, { recursive: true });

const requestLogPath = path.join(runDir, "fake-api-requests.jsonl");
const serverLogPath = path.join(runDir, "fake-api-server.log");
const portPath = path.join(runDir, "fake-api-port.txt");
writeFileSync(requestLogPath, "", "utf8");
writeFileSync(serverLogPath, "", "utf8");

const commands = JSON.parse(process.env.H1_CANARY_TOOL_COMMANDS_JSON || "[]");
if (!Array.isArray(commands) || commands.length === 0) {
  throw new Error("H1_CANARY_TOOL_COMMANDS_JSON must contain at least one command");
}

let requestCount = 0;
let messageCount = 0;

function log(line) {
  writeFileSync(serverLogPath, `${new Date().toISOString()} ${line}\n`, { flag: "a" });
}

function sse(res, events) {
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache",
    connection: "close",
  });
  for (const event of events) {
    res.write(`event: ${event.event}\n`);
    res.write(`data: ${JSON.stringify(event.data)}\n\n`);
  }
  res.end();
}

function json(res, body) {
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

function toolUseMessage(index, stream) {
  const command = commands[index];
  if (!command) {
    return finalMessage(stream);
  }

  const message = {
    id: `msg_h1_tool_${index + 1}`,
    type: "message",
    role: "assistant",
    model: "claude-opus-4-7",
    content: [
      {
        type: "tool_use",
        id: `toolu_h1_${index + 1}`,
        name: "Bash",
        input: {
          command,
          description: "H1 controlled script-cap canary",
        },
      },
    ],
    stop_reason: "tool_use",
    stop_sequence: null,
    usage: {
      input_tokens: 1,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
      output_tokens: 1,
    },
  };

  if (!stream) return message;

  const partialJson = JSON.stringify(message.content[0].input);
  return [
    {
      event: "message_start",
      data: {
        type: "message_start",
        message: { ...message, content: [], stop_reason: null },
      },
    },
    {
      event: "content_block_start",
      data: {
        type: "content_block_start",
        index: 0,
        content_block: {
          type: "tool_use",
          id: message.content[0].id,
          name: "Bash",
          input: {},
        },
      },
    },
    {
      event: "content_block_delta",
      data: {
        type: "content_block_delta",
        index: 0,
        delta: { type: "input_json_delta", partial_json: partialJson },
      },
    },
    { event: "content_block_stop", data: { type: "content_block_stop", index: 0 } },
    {
      event: "message_delta",
      data: {
        type: "message_delta",
        delta: { stop_reason: "tool_use", stop_sequence: null },
        usage: { output_tokens: 1 },
      },
    },
    { event: "message_stop", data: { type: "message_stop" } },
  ];
}

function finalMessage(stream) {
  const message = {
    id: "msg_h1_final",
    type: "message",
    role: "assistant",
    model: "claude-opus-4-7",
    content: [{ type: "text", text: "h1 canary complete" }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: {
      input_tokens: 1,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
      output_tokens: 1,
    },
  };

  if (!stream) return message;

  return [
    {
      event: "message_start",
      data: {
        type: "message_start",
        message: { ...message, content: [], stop_reason: null },
      },
    },
    {
      event: "content_block_start",
      data: {
        type: "content_block_start",
        index: 0,
        content_block: { type: "text", text: "" },
      },
    },
    {
      event: "content_block_delta",
      data: {
        type: "content_block_delta",
        index: 0,
        delta: { type: "text_delta", text: "h1 canary complete" },
      },
    },
    { event: "content_block_stop", data: { type: "content_block_stop", index: 0 } },
    {
      event: "message_delta",
      data: {
        type: "message_delta",
        delta: { stop_reason: "end_turn", stop_sequence: null },
        usage: { output_tokens: 1 },
      },
    },
    { event: "message_stop", data: { type: "message_stop" } },
  ];
}

function titleMessage(stream) {
  const message = {
    id: "msg_h1_title",
    type: "message",
    role: "assistant",
    model: "claude-opus-4-7",
    content: [{ type: "text", text: '{"title":"H1 script cap canary"}' }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: {
      input_tokens: 1,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
      output_tokens: 1,
    },
  };

  if (!stream) return message;

  return [
    {
      event: "message_start",
      data: {
        type: "message_start",
        message: { ...message, content: [], stop_reason: null },
      },
    },
    {
      event: "content_block_start",
      data: {
        type: "content_block_start",
        index: 0,
        content_block: { type: "text", text: "" },
      },
    },
    {
      event: "content_block_delta",
      data: {
        type: "content_block_delta",
        index: 0,
        delta: { type: "text_delta", text: '{"title":"H1 script cap canary"}' },
      },
    },
    { event: "content_block_stop", data: { type: "content_block_stop", index: 0 } },
    {
      event: "message_delta",
      data: {
        type: "message_delta",
        delta: { stop_reason: "end_turn", stop_sequence: null },
        usage: { output_tokens: 1 },
      },
    },
    { event: "message_stop", data: { type: "message_stop" } },
  ];
}

const server = createServer((req, res) => {
  let data = "";
  req.on("data", (chunk) => {
    data += chunk;
  });
  req.on("end", () => {
    requestCount += 1;
    let body = {};
    try {
      body = data ? JSON.parse(data) : {};
    } catch {
      body = { parse_error: true, raw: data };
    }

    writeFileSync(
      requestLogPath,
      `${JSON.stringify({ n: requestCount, method: req.method, url: req.url, body })}\n`,
      { flag: "a" },
    );
    log(`${req.method} ${req.url} stream=${Boolean(body.stream)} request=${requestCount}`);

    if (req.url?.includes("/v1/messages/count_tokens")) {
      json(res, { input_tokens: 1 });
      return;
    }

    if (!req.url?.includes("/v1/messages")) {
      json(res, { error: { type: "not_found_error", message: "not found" } });
      return;
    }

    const stream = Boolean(body.stream);
    const isTitleRequest =
      Array.isArray(body.tools) &&
      body.tools.length === 0 &&
      body.output_config?.format?.schema?.properties?.title;
    if (isTitleRequest) {
      const response = titleMessage(stream);
      if (stream) sse(res, response);
      else json(res, response);
      return;
    }

    const response = toolUseMessage(messageCount, stream);
    messageCount += 1;
    if (stream) sse(res, response);
    else json(res, response);
  });
});

server.listen(0, "127.0.0.1", () => {
  const port = server.address().port;
  writeFileSync(portPath, String(port), "utf8");
  log(`listening port=${port}`);
});
