import { AssistantError, type ToolDefinition, type AttachmentMediaType, type ChatMessage } from "./types";
import type { AssistantRuntimeConfig } from "./integration-server";
import { claudeProviderError } from "./provider-errors";

export type TextBlock = { type: "text"; text: string };
export type ToolUseBlock = { type: "tool_use"; id: string; name: string; input: unknown };
export type ToolResultBlock = { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };
export type ImageBlock = { type: "image"; source: { type: "base64"; media_type: Exclude<AttachmentMediaType, "application/pdf">; data: string } };
export type DocumentBlock = { type: "document"; source: { type: "base64"; media_type: "application/pdf"; data: string } };
export type ClaudeMessage = { role: "user" | "assistant"; content: string | (TextBlock | ToolUseBlock | ToolResultBlock | ImageBlock | DocumentBlock)[] };
export type ClaudeResponse = { content: (TextBlock | ToolUseBlock)[]; stop_reason: string; usage: { input_tokens: number; output_tokens: number } };
export type ClaudeRequestTiming = { timeoutMs?: number; deadline?: number };

export function chatMessageToClaude(message: ChatMessage): ClaudeMessage {
  if (!message.attachments?.length) return { role: message.role, content: message.content };
  const content: (TextBlock | ImageBlock | DocumentBlock)[] = [];
  for (const attachment of message.attachments) {
    content.push({ type: "text", text: `Arquivo de contexto enviado pelo usuário: ${attachment.name}` });
    if (attachment.mediaType === "application/pdf") content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: attachment.data } });
    else content.push({ type: "image", source: { type: "base64", media_type: attachment.mediaType, data: attachment.data } });
  }
  content.push({ type: "text", text: message.content });
  return { role: message.role, content };
}

export async function callClaude(messages: ClaudeMessage[], system: string, tools: ToolDefinition[], fetcher: typeof fetch = fetch, runtimeConfig?: AssistantRuntimeConfig, maxTokens = 2048, timing: ClaudeRequestTiming = {}): Promise<ClaudeResponse> {
  const config = runtimeConfig || await (await import("./integration-server")).getAssistantRuntimeConfig();
  // O teste de conexão mantém 35s; comandos podem precisar de mais tempo para ler anexos.
  // Cada rodada respeita também o prazo total do agente, incluindo a leitura do corpo.
  const timeoutMs = Math.floor(Math.min(timing.timeoutMs ?? 35000, timing.deadline === undefined ? Infinity : timing.deadline - Date.now()));
  const timeoutError = () => new AssistantError("O Claude demorou além do tempo permitido para responder.", 504, "PROVIDER_TIMEOUT");
  if (timeoutMs <= 0) throw timeoutError();
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetcher("https://api.anthropic.com/v1/messages", {
      method: "POST", cache: "no-store", signal,
      headers: { "Content-Type": "application/json", "x-api-key": config.apiKey, "anthropic-version": "2023-06-01", ...(config.workspaceId ? { "anthropic-workspace-id": config.workspaceId } : {}) },
      body: JSON.stringify({ model: config.model, max_tokens: maxTokens, system, messages, ...(tools.length ? { tools } : {}) }),
    });
    let data: ClaudeResponse;
    try { data = await response.json() as ClaudeResponse; }
    catch (error) {
      if (signal.aborted || (error instanceof Error && error.name === "TimeoutError")) throw error;
      if (!response.ok) throw claudeProviderError(response.status, null);
      if (!(error instanceof SyntaxError)) throw error;
      throw new AssistantError("O Claude retornou uma resposta inválida.", 502, "INVALID_RESPONSE");
    }
    if (!response.ok) {
      // Não repassa o erro bruto nem repete comandos.
      throw claudeProviderError(response.status, data);
    }
    if (!data || !Array.isArray(data.content)) throw new AssistantError("O Claude retornou uma resposta inválida.", 502, "INVALID_RESPONSE");
    return { ...data, content: data.content.filter((block) => block?.type === "text" || block?.type === "tool_use") };
  } catch (error) {
    if (error instanceof AssistantError) throw error;
    if (signal.aborted || (error instanceof Error && error.name === "TimeoutError")) throw timeoutError();
    throw new AssistantError("A comunicação com o Claude foi interrompida.", 502, "PROVIDER_CONNECTION_ERROR");
  }
}
