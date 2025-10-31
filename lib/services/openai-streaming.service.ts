/**
 * OpenAI Streaming Service
 *
 * Shared service for streaming responses from OpenAI's Responses API.
 * Extracts common streaming logic to avoid code duplication across routes.
 */

import { getOpenAIClient } from '@/lib/openai';

const WEB_SEARCH_TOOL = {
  type: 'web_search' as const
};

export interface StreamingOptions {
  /** Input messages for the OpenAI API */
  input: any[];
  /** Whether to enable web search */
  webSearch: boolean;
  /** Conversation ID for storing the response (if provided, store will be set to true) */
  conversationId?: string | null;
  /** Maximum number of output tokens */
  maxOutputTokens: number;
  /** Model to use (defaults to gpt-4o) */
  model?: string;
}

export interface StreamingEvent {
  type: 'partial' | 'complete' | 'tool' | 'error';
  content?: string;
  responseId?: string;
  toolsUsed?: string[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
  };
  error?: string;
}

export interface StreamingCallbacks {
  /** Called when a partial content delta is received */
  onPartial?: (content: string) => void;
  /** Called when a tool is used */
  onTool?: (toolName: string) => void;
  /** Called when the response is complete */
  onComplete?: (event: StreamingEvent) => void;
  /** Called when an error occurs */
  onError?: (error: Error) => void;
}

/**
 * Stream a response from OpenAI's Responses API
 *
 * @param options - Streaming configuration options
 * @param callbacks - Event callbacks for handling streaming events
 * @returns The complete assistant content and response metadata
 */
export async function streamOpenAIResponse(
  options: StreamingOptions,
  callbacks: StreamingCallbacks = {}
): Promise<{ content: string; responseId: string | null; toolsUsed: string[] }> {
  const {
    input,
    webSearch,
    conversationId,
    maxOutputTokens,
    model = 'gpt-4o',
  } = options;

  const openai = getOpenAIClient();

  // Build the request configuration
  const requestConfig: any = {
    model,
    input,
    stream: true,
    max_output_tokens: maxOutputTokens
  };

  // Add web search tool if enabled
  if (webSearch) {
    requestConfig.tools = [WEB_SEARCH_TOOL];
  }

  // Add conversation storage if conversationId is provided
  if (conversationId) {
    requestConfig.conversation = conversationId;
    requestConfig.store = true;
  }

  const response = await openai.responses.create(requestConfig);

  let assistantContent = '';
  let responseId: string | null = null;
  const toolsUsed: string[] = [];

  // Process the streaming response
  const responseStream = response as any;
  for await (const event of responseStream) {
    if (event.type === 'response.created') {
      responseId = (event as any).response?.id || null;
    } else if (event.type === 'response.web_search_call.in_progress' ||
               event.type === 'response.web_search_call.searching') {
      // Only add to toolsUsed once (on the first web search event)
      if (!toolsUsed.includes('web_search')) {
        toolsUsed.push('web_search');
        if (callbacks.onTool) {
          callbacks.onTool('web_search');
        }
      }
    } else if (event.type === 'response.output_item.delta') {
      // Try different possible paths for the text content
      const deltaEvent = event as any;
      const textContent =
        deltaEvent.delta?.text ||
        deltaEvent.delta?.content ||
        deltaEvent.output_item?.delta?.text ||
        deltaEvent.output_item?.delta?.content ||
        '';

      if (textContent) {
        assistantContent += textContent;
        if (callbacks.onPartial) {
          callbacks.onPartial(textContent);
        }
      }
    } else if (event.type === 'response.output_text.delta') {
      const deltaEvent = event as any;
      const textContent = deltaEvent.delta || '';

      if (textContent) {
        assistantContent += textContent;
        if (callbacks.onPartial) {
          callbacks.onPartial(textContent);
        }
      }
    } else if (event.type === 'response.completed') {
      const completedResponse = (event as any).response;

      // Get the full content from the completed response if available
      if (completedResponse?.output?.[0]?.content?.[0]?.text) {
        assistantContent = completedResponse.output[0].content[0].text;
      }

      if (callbacks.onComplete) {
        callbacks.onComplete({
          type: 'complete',
          content: assistantContent,
          responseId: responseId || completedResponse?.id,
          toolsUsed,
          usage: {
            input_tokens: completedResponse?.usage?.input_tokens,
            output_tokens: completedResponse?.usage?.output_tokens,
            total_tokens: completedResponse?.usage?.total_tokens
          }
        });
      }
    } else if (event.type === 'error') {
      const error = (event as any).error;
      const errorMessage = error?.message || 'Streaming error';
      const errorObj = new Error(errorMessage);

      if (callbacks.onError) {
        callbacks.onError(errorObj);
      }
      throw errorObj;
    }
  }

  return {
    content: assistantContent,
    responseId,
    toolsUsed
  };
}