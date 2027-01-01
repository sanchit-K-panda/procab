import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AiClientError,
  auditRewriteOutput,
  buildProcabModelfile,
  chooseOllamaModel,
  classifyOllamaModel,
  cleanRewriteText,
  createProcabOllamaModel,
  listOllamaModels,
  rewriteWithAi,
  stripThinkingBlocks,
  warmOllamaModel,
  type AiConfig,
} from "@procab/engine";

const baseConfig: AiConfig = {
  provider: "ollama",
  ollamaUrl: "http://127.0.0.1:11434",
  ollamaModel: "qwen2.5-coder:1.5b",
  apiBaseUrl: "https://api.openai.com/v1",
  apiModel: "gpt-4o-mini",
  apiKey: "",
  timeoutMs: 5000,
};

/** NDJSON chunks exactly like Ollama's streaming /api/chat. */
function ndjsonResponse(parts: readonly string[]): Response {
  const enc = new TextEncoder();
  const lines = parts.map((p) => JSON.stringify({ message: { content: p }, done: false }) + "\n");
  lines.push(JSON.stringify({ done: true }) + "\n");
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const l of lines) controller.enqueue(enc.encode(l));
      controller.close();
    },
  });
  return new Response(stream, { status: 200 });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Ollama & AI adapter", () => {
  it("lists installed Ollama models cleanly", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ models: [{ name: "qwen2.5-coder:7b" }, { name: "deepseek-r1:8b" }] }),
      }),
    );
    const res = await listOllamaModels(baseConfig.ollamaUrl);
    expect(res.online).toBe(true);
    expect(res.models).toEqual(["qwen2.5-coder:7b", "deepseek-r1:8b"]);
  });

  it("handles offline Ollama gracefully", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNREFUSED")));
    const res = await listOllamaModels(baseConfig.ollamaUrl);
    expect(res.online).toBe(false);
    expect(res.models).toEqual([]);
    expect(res.error).toContain("Ollama");
  });

  it("streams a plain-text rewrite from a small local model with tight limits", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(ndjsonResponse(["Here's the rewritten prompt:\n", "Debounce the search input ", "(300 ms)."]));
    vi.stubGlobal("fetch", fetchMock);

    const out = await rewriteWithAi("wait after typing before calling search API", "surgical", baseConfig);
    expect(out.provider).toBe("ollama");
    expect(out.model).toBe("qwen2.5-coder:1.5b");
    expect(out.rewritten).toBe("Debounce the search input (300 ms).");

    const body = JSON.parse((fetchMock.mock.calls[0]?.[1] as { body: string }).body) as Record<string, unknown>;
    expect(body.stream).toBe(true);
    expect(body.format).toBeUndefined();
    expect(body.keep_alive).toBe("30m");
    expect(body.options).toMatchObject({ num_ctx: 2048 });
    expect((body.options as { num_predict: number }).num_predict).toBeLessThanOrEqual(512);
  });

  it("still validates the JSON contract with Zod when a model returns JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          message: {
            content: JSON.stringify({
              rewritten: "Debounce the search input (300ms) and eliminate the N+1 query.",
              summary: "Replaced vague timing and loop phrases with exact terms.",
              changes: [{ before: "wait after typing", after: "debounce (300ms)", why: "Exact rate-control term" }],
            }),
          },
        }),
      }),
    );
    const out = await rewriteWithAi("wait after typing before calling search API", "surgical", baseConfig);
    expect(out.rewritten).toContain("Debounce");
    expect(out.changes).toHaveLength(1);
  });

  it("rejects malformed schema responses with typed AiClientError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ message: { content: '{"wrong_field": 123}' } }),
      }),
    );
    await expect(rewriteWithAi("test prompt", "concise", baseConfig)).rejects.toMatchObject({
      name: "AiClientError",
      code: "invalid_output",
    } satisfies Partial<AiClientError>);
  });

  it("reports a timeout (not 'unreachable') when the model never answers", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener("abort", () =>
              reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
            );
          }),
      ),
    );
    const pending = rewriteWithAi("fix this", "surgical", baseConfig);
    const assertion = expect(pending).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(45_001);
    await assertion;
  });

  it("fails closed when provider is off or cloud API key is missing", async () => {
    await expect(rewriteWithAi("test", "concise", { ...baseConfig, provider: "off" })).rejects.toMatchObject({
      code: "disabled",
    });
    await expect(
      rewriteWithAi("test", "concise", { ...baseConfig, provider: "openai_compat", apiKey: "" }),
    ).rejects.toMatchObject({ code: "missing_key" });
  });

  it("warms the model with an empty prompt and keep_alive", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    await expect(warmOllamaModel("http://127.0.0.1:11434/", "qwen2.5-coder:1.5b")).resolves.toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as [string, { body: string }];
    expect(url).toBe("http://127.0.0.1:11434/api/generate");
    expect(JSON.parse(init.body)).toMatchObject({ model: "qwen2.5-coder:1.5b", prompt: "", keep_alive: "30m" });
  });

  it("returns false from warm-up when Ollama is down", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNREFUSED")));
    await expect(warmOllamaModel("http://127.0.0.1:11434", "x")).resolves.toBe(false);
  });

  it("invokes onToken incrementally while streaming Ollama NDJSON chunks", async () => {
    const encoder = new TextEncoder();
    const chunks = [
      `${JSON.stringify({ message: { content: "Refactor " } })}\n`,
      `${JSON.stringify({ message: { content: "parseConfig " } })}\n`,
      `${JSON.stringify({ message: { content: "with strict types." }, done: true })}\n`,
    ];
    let idx = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (idx < chunks.length) {
          controller.enqueue(encoder.encode(chunks[idx++]!));
        } else {
          controller.close();
        }
      },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(stream, { status: 200 })));

    const partials: string[] = [];
    const res = await rewriteWithAi("clean up parseConfig", "surgical", baseConfig, null, undefined, (partial) => {
      partials.push(partial);
    });
    expect(partials).toEqual([
      "Refactor",
      "Refactor parseConfig",
      "Refactor parseConfig with strict types.",
    ]);
    expect(res.rewritten).toBe("Refactor parseConfig with strict types.");
  });
});

describe("chooseOllamaModel", () => {
  const installed = ["qwen2.5-coder:7b", "qwen2.5-coder:1.5b", "deepseek-r1:8b", "glm-5:cloud"];

  it("prefers the fast 1.5b model over a configured 7b on CPU", () => {
    expect(chooseOllamaModel("qwen2.5-coder:7b", installed)).toBe("qwen2.5-coder:1.5b");
  });

  it("keeps an already-fast configured model", () => {
    expect(chooseOllamaModel("qwen2.5-coder:1.5b", installed)).toBe("qwen2.5-coder:1.5b");
  });

  it("never picks reasoning, cloud or embedding models when a plain model exists", () => {
    expect(chooseOllamaModel("deepseek-r1:8b", ["deepseek-r1:8b", "glm-5:cloud", "nomic-embed-text", "llama3.1:8b"])).toBe(
      "llama3.1:8b",
    );
  });

  it("falls back to the configured big model when nothing smaller exists", () => {
    expect(chooseOllamaModel("qwen2.5-coder:7b", ["qwen2.5-coder:7b"])).toBe("qwen2.5-coder:7b");
  });

  it("returns null when nothing is installed", () => {
    expect(chooseOllamaModel("qwen2.5-coder:1.5b", [])).toBeNull();
  });
});

describe("cleanRewriteText", () => {
  it("strips preambles, fences, thinking blocks, leaked context/findings headers, and wrapping quotes", () => {
    expect(cleanRewriteText("Here is the rewritten prompt:\n```\nUse strict types.\n```")).toBe("Use strict types.");
    expect(cleanRewriteText('"Use strict types."')).toBe("Use strict types.");
    expect(cleanRewriteText("<user_prompt>Cut filler.</user_prompt>")).toBe("Cut filler.");
    expect(cleanRewriteText("<think>let me analyze this carefully...</think>\nRefactor `auth.ts` with guard clauses.")).toBe(
      "Refactor `auth.ts` with guard clauses.",
    );
    expect(stripThinkingBlocks("<think>still thinking without close")).toBe("");
    expect(
      cleanRewriteText(
        'Deterministic findings (apply where correct):\n- "clean" -> Explicit criteria (Use rules.)\n\nConvert the logo to WebP.',
      ),
    ).toBe("Convert the logo to WebP.");
  });
});

describe("Engine 2 & 3 — model classification, Modelfile, and few-shot steering", () => {
  it("classifies models and prioritizes custom procab-coach over base models", () => {
    expect(classifyOllamaModel("procab-coach:latest")).toBe("recommended");
    expect(classifyOllamaModel("qwen2.5-coder:1.5b")).toBe("recommended");
    expect(classifyOllamaModel("deepseek-r1:8b")).toBe("reasoning_slow");
    expect(classifyOllamaModel("nomic-embed-text")).toBe("embedding");
    expect(classifyOllamaModel("glm-5:cloud")).toBe("cloud");
    expect(chooseOllamaModel("deepseek-r1:8b", ["qwen2.5-coder:1.5b", "procab-coach:latest", "deepseek-r1:8b"])).toBe(
      "procab-coach:latest",
    );
  });

  it("builds Modelfile and calls Ollama /api/create cleanly", async () => {
    const mf = buildProcabModelfile("qwen2.5-coder:1.5b");
    expect(mf).toContain("FROM qwen2.5-coder:1.5b");
    expect(mf).toContain("PARAMETER temperature 0.1");

    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    const created = await createProcabOllamaModel("http://127.0.0.1:11434", "qwen2.5-coder:1.5b");
    expect(created).toEqual({ ok: true, model: "procab-coach" });
    const [url, init] = fetchMock.mock.calls[0] as [string, { body: string }];
    expect(url).toBe("http://127.0.0.1:11434/api/create");
    expect(JSON.parse(init.body)).toMatchObject({ model: "procab-coach", from: "qwen2.5-coder:1.5b" });
  });

  it("sends multi-turn few-shot messages and locked decoding to Ollama and disables think on R1", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(`${JSON.stringify({ message: { content: "Diagnose the race condition." }, done: true })}\n`, {
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await rewriteWithAi("fix this bug", "surgical", { ...baseConfig, ollamaModel: "deepseek-r1:8b" });
    const [, init] = fetchMock.mock.calls[0] as [string, { body: string }];
    const body = JSON.parse(init.body) as {
      think?: boolean;
      options: { temperature: number; top_p: number };
      messages: { role: string; content: string }[];
    };
    expect(body.think).toBe(false);
    expect(body.options.temperature).toBe(0.1);
    expect(body.options.top_p).toBe(0.15);
    expect(body.messages.length).toBe(6);
  });

  it("preserves planning intent in local prompt and flags literal placeholders or drift", async () => {
    const raw =
      "so lets start with the remaining work that is remaining for prrocab studio what all we can add or improve in the app to match the fuctonality of grammerly in terms of our features";
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        `${JSON.stringify({
          message: {
            content:
              "Implement a feature to allow users to upload files, integrate with Grammarly's API for spell checking and grammar correction.",
          },
          done: true,
        })}\n`,
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const out = await rewriteWithAi(raw, "surgical", { ...baseConfig, ollamaModel: "procab-coach:latest" });
    const [, init] = fetchMock.mock.calls[0] as [string, { body: string }];
    const body = JSON.parse(init.body) as {
      messages: { role: string; content: string }[];
    };
    const systemText = body.messages[0]?.content ?? "";
    const userText = body.messages[body.messages.length - 1]?.content ?? "";
    const assistantShots = body.messages.filter((m) => m.role === "assistant").map((m) => m.content).join("\n");

    expect(systemText).not.toContain("or <placeholder>");
    expect(userText).not.toContain("Add concise placeholders if missing");
    expect(assistantShots).not.toMatch(/^Implement\b/im);
    expect(out.warnings?.length ?? 0).toBeGreaterThan(0);
    expect(out.summary).toBe("");
  });

  it("re-attaches existing Constraints and Verification sections verbatim on local Ollama rewrites", async () => {
    const raw =
      "what all we can add or improve in the app to match grammarly features" +
      "\n\nConstraints:\n- Minimal diff.\n\nVerification:\n- Run tests.";
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        `${JSON.stringify({
          message: {
            content: "Audit the app to list feature gaps and improvements needed to match Grammarly.",
          },
          done: true,
        })}\n`,
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const out = await rewriteWithAi(raw, "surgical", { ...baseConfig, ollamaModel: "procab-coach:latest" });
    const [, init] = fetchMock.mock.calls[0] as [string, { body: string }];
    const body = JSON.parse(init.body) as { messages: { role: string; content: string }[] };
    const sentUser = body.messages[body.messages.length - 1]?.content ?? "";
    expect(sentUser).not.toContain("Constraints:");
    expect(out.rewritten).toContain("Constraints:\n- Minimal diff.");
    expect(out.rewritten).toContain("Verification:\n- Run tests.");
    expect(out.warnings).toBeUndefined();
  });

  it("rejects gibberish before calling Ollama", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const mash =
      "dalfjda;lkjf adslkjf\nldskjflaskdfjaslkdfjdsal;kfjdsalfkjdsfkljdslfkjdslkjfladsjf\nlksjfew[afjiopiojdalkfjaeif[aeijfalkw";
    await expect(rewriteWithAi(mash, "surgical", baseConfig)).rejects.toMatchObject({
      name: "AiClientError",
      code: "invalid_output",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("deduplicates echoed trailing sections, clears summary on identical output, and catches bypasses", async () => {
    const raw = "Audit auth middleware\n\nConstraints:\n- Minimal diff.\n\nVerification:\n- Run tests.";
    const echoed = "Audit the auth middleware.\n\nConstraints:\n- Minimal diff.\n\nVerification:\n- Run tests.";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(`${JSON.stringify({ message: { content: echoed }, done: true })}\n`, { status: 200 }),
      ),
    );
    const out = await rewriteWithAi(raw, "surgical", { ...baseConfig, ollamaModel: "procab-coach:latest" });
    expect(out.rewritten.match(/Constraints:/g)).toHaveLength(1);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(`${JSON.stringify({ message: { content: "fix the login crash" }, done: true })}\n`, { status: 200 }),
      ),
    );
    const same = await rewriteWithAi("fix the login crash", "surgical", baseConfig);
    expect(same.summary).toBe("");

    expect(auditRewriteOutput("Refactor `uploadFile` helper", "Refactor upload helper `uploadFile`.")).toEqual([]);
    expect(auditRewriteOutput("Check `user_api_client` timeout", "Check API client `user_api_client` timeout.")).toEqual([]);
    expect(auditRewriteOutput("Fix the login page", "Add file uploading to the login page.").length).toBeGreaterThan(0);
    expect(auditRewriteOutput("Fix login button", "Fix the login button in <specify target file>.").length).toBeGreaterThan(0);
    expect(auditRewriteOutput("Audit remaining work", "Please implement the remaining roadmap items.").length).toBeGreaterThan(0);
  });
});

describe("auditRewriteOutput", () => {
  it("flags literal placeholders, dropped sections, intent flips, and hallucinated terms", () => {
    const raw =
      "so lets start with the remaining work for prrocab studio what all we can add or improve to match grammarly features" +
      "\n\nConstraints:\n- Minimal diff.\n\nVerification:\n- Run tests.";
    const bad =
      "Implement a <placeholder> to upload files and integrate with Grammarly's API.";
    const warnings = auditRewriteOutput(raw, bad);
    expect(warnings.some((w) => w.includes("placeholder"))).toBe(true);
    expect(warnings.some((w) => w.includes("Constraints"))).toBe(true);
    expect(warnings.some((w) => w.includes("planning or audit"))).toBe(true);
    expect(warnings.some((w) => w.includes("upload"))).toBe(true);
    expect(warnings.some((w) => w.includes("api"))).toBe(true);
  });

  it("returns no warnings for a faithful planning rewrite", () => {
    const raw =
      "so lets start with the remaining work for procab studio what all we can add or improve to match grammarly features" +
      "\n\nConstraints:\n- Minimal diff.\n\nVerification:\n- Run tests.";
    const good =
      "Audit Procab Studio to list remaining work and feature improvements needed to match Grammarly.\n\nConstraints:\n- Minimal diff.\n\nVerification:\n- Run tests.";
    expect(auditRewriteOutput(raw, good)).toEqual([]);
  });
});
