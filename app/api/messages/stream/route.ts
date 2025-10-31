import {NextRequest, NextResponse} from 'next/server';


// Force dynamic rendering for API route
export const dynamic = "force-dynamic";

import {getOpenAIClient} from '@/lib/openai';
import {createLogger} from '@/lib/logger';
import {streamOpenAIResponse} from '@/lib/services/openai-streaming.service';

// Create logger for this route
const logger = createLogger('/api/messages/stream', 'POST');

const REGULAR_CHAT_SYSTEM_PROMPT = `You are a helpful assistant, help users answering their questions, use web search tool when applicable`;


// POST /api/messages/stream - Send message and stream response using Responses API
export async function POST(req: NextRequest) {

    try {

        // Handle JSON without files
        const json = await req.json();
        const content = json.content;

        // Create SSE stream
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
            async start(controller) {
                try {

                    // Build input messages array - conditionally include system prompt
                    const inputMessages: any[] = [];
                    inputMessages.push({role: 'system', content: REGULAR_CHAT_SYSTEM_PROMPT});
                    inputMessages.push({role: 'user', content: content});

                    // Use shared streaming service
                    const {content: assistantContent, responseId, toolsUsed} = await streamOpenAIResponse(
                        {
                            input: inputMessages,
                            webSearch: true,
                            maxOutputTokens: 2000,
                            model: 'gpt-5-2025-08-07'
                        },
                        {
                            onPartial: (content) => {
                                // Send partial content to client
                                const sseData = JSON.stringify({
                                    type: 'partial',
                                    content
                                });
                                controller.enqueue(encoder.encode(`data: ${sseData}\n\n`));
                            },
                            onTool: (toolName) => {
                                logger.info(`${toolName} started`);
                                // Send tool usage notification to client
                                const toolData = JSON.stringify({
                                    type: 'tool',
                                    tool: toolName
                                });
                                controller.enqueue(encoder.encode(`data: ${toolData}\n\n`));
                            },
                            onComplete: (event) => {
                                logger.info('Response completed', {
                                    responseId: event.responseId,
                                    toolsUsed: event.toolsUsed?.length ? event.toolsUsed.join(', ') : 'None',
                                    outputLength: event.content?.length,
                                    tokenUsage: event.usage
                                });
                            },
                            onError: (error) => {
                                logger.error('Streaming error', error);
                            }
                        }
                    );

                    // Send complete message
                    const completeData = JSON.stringify({
                        type: 'complete',
                        content: assistantContent,
                        metadata: {
                            responseId,
                            toolsUsed
                        }
                    });
                    controller.enqueue(encoder.encode(`data: ${completeData}\n\n`));

                    controller.close();

                } catch (error) {
                    logger.error('Streaming error', error);

                    // Send error to client
                    const errorData = JSON.stringify({
                        type: 'error',
                        error: error instanceof Error ? error.message : 'Failed to generate response'
                    });
                    controller.enqueue(encoder.encode(`data: ${errorData}\n\n`));
                    controller.close();
                }
            }
        });

        return new NextResponse(stream, {
            headers: {
                'Content-Type': 'text/event-stream',
                'Cache-Control': 'no-cache',
                'Connection': 'keep-alive',
                'X-Accel-Buffering': 'no' // Disable Nginx buffering
            }
        });

    } catch (error) {
        logger.error('Message stream error', error);
        return NextResponse.json({
            success: false,
            error: {code: 'SERVER_ERROR', message: 'Failed to process message'}
        }, {status: 500});
    }
}
