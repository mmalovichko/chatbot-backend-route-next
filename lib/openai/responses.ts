import { getOpenAIClient } from '../openai';

export interface ConversationResponse {
  id: string;
  object: string;
  created_at: number;
  metadata?: Record<string, any>;
}

export interface ResponseMessage {
  id: string;
  content: Array<{
    text: string;
    type: 'output_text';
  }>;
  role: 'assistant';
  status: 'completed';
  type: 'message';
}

export interface ResponseResult {
  id: string;
  created_at: number;
  conversation?: { id: string };
  output: ResponseMessage[];
  model: string;
  status: 'completed' | 'failed';
  usage: {
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
  };
}

export class ResponsesAPIClient {

  /**
   * Create a new conversation in OpenAI
   */
  async createConversation(metadata: Record<string, any>): Promise<ConversationResponse> {
    const response = await fetch('https://api.openai.com/v1/conversations', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        metadata: metadata
      })
    });

    if (!response.ok) {
      throw new Error(`Failed to create conversation: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Send a message to the conversation
   */
  async sendMessage(
    conversationId: string, 
    message: string, 
    systemPrompt?: string,
    tools?: any[]
  ): Promise<ResponseResult> {
    const input = [];
    
    if (systemPrompt) {
      input.push({ role: 'system', content: systemPrompt });
    }
    
    input.push({ role: 'user', content: message });

    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
        'OpenAI-Beta': 'responses=v1'
      },
      body: JSON.stringify({
        model: 'gpt-5-2025-08-07',
        conversation: conversationId,
        input,
        tools,
        temperature: 0.7,
        max_output_tokens: 5000,
        store: true
      })
    });

    if (!response.ok) {
      throw new Error(`Failed to send message: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Stream a message response
   */
  async streamMessage(
    conversationId: string, 
    message: string, 
    systemPrompt?: string
  ): Promise<ReadableStream> {
    const input = [];
    
    if (systemPrompt) {
      input.push({ role: 'system', content: systemPrompt });
    }
    
    input.push({ role: 'user', content: message });

    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
        'OpenAI-Beta': 'responses=v1'
      },
      body: JSON.stringify({
        model: 'gpt-5-2025-08-07',
        conversation: conversationId,
        input,
        stream: true,
        temperature: 0.7,
        max_output_tokens: 1000
      })
    });

    if (!response.ok) {
      throw new Error(`Failed to stream message: ${response.statusText}`);
    }

    return response.body!;
  }

  /**
   * Upload a file to OpenAI
   */
  async uploadFile(file: Buffer, filename: string): Promise<any> {
    const openai = getOpenAIClient();
    const fileObj = await openai.files.create({
      file: new File([file], filename),
      purpose: 'assistants'
    });
    return fileObj;
  }
}

// Export singleton instance
export const openaiClient = new ResponsesAPIClient();