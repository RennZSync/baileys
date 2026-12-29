export declare function normalizeVoiceText(value: unknown): string;
export declare function matchVoiceWakePhrase(transcript: unknown, phrases?: string | string[]): { phrase: string; normalizedPhrase: string; normalizedTranscript: string } | null;
export declare function removeVoiceWakePhrase(transcript: unknown, wakePhrase: unknown): string;
export declare function bindVoiceRecognition(sock: any, config?: Record<string, any>, dependencies?: Record<string, any>): () => void;
