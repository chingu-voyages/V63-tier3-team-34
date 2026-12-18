/** One turn of a conversation with a language model. */
export interface ChatMessage {
  role: 'system' | 'user'
  content: string
}

/** How an answer is wanted. Left out, the answer is plain text of the writer's usual length. */
export interface WriteOptions {
  /** The answer is one JSON object. The conversation has to ask for JSON in words as well. */
  json?: boolean
  /** The longest answer the model may give, in tokens. */
  maxTokens?: number
}

/** Something that writes text when asked: a language model behind an API. */
export interface TextWriter {
  /** The model's answer to the conversation. Rejects when it could not be had. */
  write(messages: ChatMessage[], options?: WriteOptions): Promise<string>
}
