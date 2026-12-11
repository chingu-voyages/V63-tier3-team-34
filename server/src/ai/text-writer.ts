/** One turn of a conversation with a language model. */
export interface ChatMessage {
  role: 'system' | 'user'
  content: string
}

/** Something that writes text when asked: a language model behind an API. */
export interface TextWriter {
  /** The model's answer to the conversation. Rejects when it could not be had. */
  write(messages: ChatMessage[]): Promise<string>
}
