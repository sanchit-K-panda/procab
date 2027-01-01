import { describe, expect, it } from "vitest";
import {
  extractHostFromUrl,
  formatSurfaceLabel,
  isAiOrCodingSurface,
  isCodingAgentSurface,
  isPlaceholderEcho,
  looksLikePrompt,
  looksLikeScreenDump,
} from "@procab/engine";

describe("looksLikePrompt", () => {
  it("accepts Antigravity ComboBox message input once 4+ words are typed", () => {
    expect(
      looksLikePrompt("ok so make it overlay on all apps", {
        processName: "Antigravity IDE",
        fieldName: "Message input",
      }),
    ).toBe(true);
  });

  it("accepts browser ChatGPT/Claude prompt boxes and tech prompts anywhere", () => {
    expect(
      looksLikePrompt("help me refactor this function with guard clauses", {
        processName: "chrome",
        fieldName: "Ask anything",
      }),
    ).toBe(true);
    expect(
      looksLikePrompt("make the checkout api endpoint idempotent and strict types", {
        processName: "notepad",
        fieldName: "Text Editor",
      }),
    ).toBe(true);
  });

  it("filters out address bars, passwords, URLs, JSON blobs, commands, and casual chats", () => {
    expect(
      looksLikePrompt("hello world how are you doing today", {
        processName: "chrome",
        fieldName: "Address and search bar",
      }),
    ).toBe(false);
    expect(
      looksLikePrompt("https://chatgpt.com/c/12345", {
        processName: "chrome",
        fieldName: "Message",
      }),
    ).toBe(false);
    expect(
      looksLikePrompt('{"token":"abc","ok":true}', {
        processName: "Antigravity IDE",
        fieldName: "Message input",
      }),
    ).toBe(false);
    expect(
      looksLikePrompt("npm run build --watch", {
        processName: "WindowsTerminal",
        fieldName: "Terminal",
      }),
    ).toBe(false);
    expect(
      looksLikePrompt("hey bro are we getting pizza tonight at eight", {
        processName: "WhatsApp",
        fieldName: "Type a message",
      }),
    ).toBe(false);
  });

  it("allows short classic prompts like 'fix this' and formats labels cleanly", () => {
    expect(
      looksLikePrompt("Fix this!", { processName: "Antigravity IDE", fieldName: "Message input" }),
    ).toBe(true);
    expect(formatSurfaceLabel("Antigravity IDE")).toBe("ANTIGRAVITY");
    expect(formatSurfaceLabel("msedge")).toBe("EDGE");
    expect(formatSurfaceLabel("chrome")).toBe("CHROME");
    expect(formatSurfaceLabel("claude")).toBe("CLAUDE");
  });

  it("rejects full-screen UI chrome dumps while allowing multi-line prompts", () => {
    const dump = [
      "Toggle Sidebar",
      "Search Conversations",
      "More actions",
      "New Conversation",
      "Load older messages",
      "Conversation Log",
      "Agent said",
      "Every bug from your screenshot is fixed and rebuilt",
    ].join("\n");
    expect(looksLikeScreenDump(dump)).toBe(true);
    expect(
      looksLikePrompt(dump, { processName: "Antigravity IDE", fieldName: "Message input" }),
    ).toBe(false);

    const realMultiLine = "Refactor parseConfig to use strict types.\nAdd boundary value tests.\nReturn typed errors.";
    expect(looksLikeScreenDump(realMultiLine)).toBe(false);
    expect(
      looksLikePrompt(realMultiLine, { processName: "Antigravity IDE", fieldName: "Message input" }),
    ).toBe(true);
  });

  it("detects AI web surfaces and workspace windows titled procab-v2 via windowTitle", () => {
    expect(
      isAiOrCodingSurface({
        processName: "chrome",
        fieldName: "",
        windowTitle: "ChatGPT - Google Chrome",
      }),
    ).toBe(true);
    expect(
      isAiOrCodingSurface({
        processName: "msedge",
        fieldName: "",
        windowTitle: "Claude - Microsoft Edge",
      }),
    ).toBe(true);
    expect(formatSurfaceLabel("chrome", "ChatGPT - Google Chrome")).toBe("CHATGPT");
    expect(formatSurfaceLabel("chrome", "Claude - Google Chrome")).toBe("CLAUDE");
    expect(formatSurfaceLabel("chrome", "Google Gemini - Google Chrome")).toBe("GEMINI");
    expect(
      formatSurfaceLabel("Antigravity IDE", "procab-v2 - Antigravity IDE - .gitignore"),
    ).toBe("ANTIGRAVITY");
  });

  it("filters empty-box aria-label/placeholder echoes without dropping real prompts", () => {
    expect(isPlaceholderEcho("Message input", "Message input")).toBe(true);
    expect(isPlaceholderEcho("Ask anything, @ to mention, / for actions", "Message input")).toBe(true);
    expect(isPlaceholderEcho("Message ChatGPT", "")).toBe(true);
    expect(isPlaceholderEcho("refactor this auth middleware with strict types", "Message input")).toBe(false);
    expect(isPlaceholderEcho("ask anything about oauth token rotation", "Message input")).toBe(false);
  });

  it("strictly allows coding agents via URL host, title, or custom allowlist and rejects generic browser chats", () => {
    expect(extractHostFromUrl("https://www.replit.com/@sanchit/procab")).toBe("replit.com");
    expect(extractHostFromUrl("lovable.dev/projects/123")).toBe("lovable.dev");
    expect(extractHostFromUrl("chrome://settings")).toBe("");

    expect(
      isCodingAgentSurface({
        processName: "chrome",
        fieldName: "",
        windowTitle: "My Dashboard - Google Chrome",
        urlHost: "replit.com",
      }),
    ).toBe(true);
    expect(
      isCodingAgentSurface({
        processName: "chrome",
        fieldName: "",
        windowTitle: "Untitled App - Google Chrome",
        urlHost: "app.lovable.dev",
      }),
    ).toBe(true);
    expect(
      isCodingAgentSurface(
        {
          processName: "msedge",
          fieldName: "Prompt",
          windowTitle: "Internal Tool - Microsoft Edge",
          urlHost: "ai.internal.corp",
        },
        ["internal.corp"],
      ),
    ).toBe(true);

    // Reject generic web chats, search, and unrelated apps even if fieldName says "Message" or "Chat".
    expect(
      isCodingAgentSurface({
        processName: "chrome",
        fieldName: "Type a message",
        windowTitle: "WhatsApp Web - Google Chrome",
        urlHost: "web.whatsapp.com",
      }),
    ).toBe(false);
    expect(
      isCodingAgentSurface({
        processName: "chrome",
        fieldName: "Message #general",
        windowTitle: "Discord - Google Chrome",
        urlHost: "discord.com",
      }),
    ).toBe(false);
    expect(
      isCodingAgentSurface({
        processName: "notepad",
        fieldName: "Text Editor",
        windowTitle: "notes.txt - Notepad",
      }),
    ).toBe(false);

    expect(formatSurfaceLabel("chrome", "My App - Google Chrome", "replit.com")).toBe("REPLIT");
    expect(formatSurfaceLabel("chrome", "Workspace", "lovable.dev")).toBe("LOVABLE");
    expect(formatSurfaceLabel("chrome", "Chat - Google Chrome", "v0.dev")).toBe("V0");

    // Known non-agent URL hosts must never be bypassed by tab titles mentioning AI tool names.
    expect(
      isCodingAgentSurface({
        processName: "chrome",
        fieldName: "Compose",
        windowTitle: "Email about Claude - Gmail",
        urlHost: "mail.google.com",
      }),
    ).toBe(false);
    expect(
      formatSurfaceLabel("chrome", "Email about Claude - Gmail", "mail.google.com"),
    ).toBe("CHROME");
    expect(
      isCodingAgentSurface(
        {
          processName: "chrome",
          fieldName: "Search",
          windowTitle: "replit.com - Google Search",
          urlHost: "google.com",
        },
        ["replit.com"],
      ),
    ).toBe(false);
    expect(extractHostFromUrl("http://localhost:3000/chat")).toBe("localhost");
    expect(extractHostFromUrl("https://replit.com.")).toBe("replit.com");
    expect(
      isCodingAgentSurface(
        { processName: "chrome", fieldName: "", windowTitle: "Local", urlHost: "http://localhost:3000/chat" },
        ["localhost:3000"],
      ),
    ).toBe(true);
  });
});
