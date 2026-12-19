export type AiToolId = 'chat' | 'image' | 'thumbnail' | 'website' | 'code' | 'writer' | 'pdf';

export interface ToolCapabilityStatus {
  chat: boolean;
  router: boolean;
  website: boolean;
  code: boolean;
  writer: boolean;
  pdf: boolean;
  image: boolean;
}

export interface WebsiteArtifact {
  title: string;
  summary: string;
  indexHtml: string;
  stylesCss: string;
  scriptJs: string;
  previewHtml: string;
}

export interface ThumbnailArtifact {
  headline: string;
  kicker: string;
  subtitle: string;
  bgStart: string;
  bgEnd: string;
  accentColor: string;
  textColor: string;
}

export interface ImageArtifact {
  connected: boolean;
  imageDataUrl?: string;
  prompt: string;
  style: string;
  aspectRatio: string;
  message?: string;
}

export interface PdfAttachmentMeta {
  filename: string;
  fileSizeBytes: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  routedTool?: AiToolId;
  attachment?: PdfAttachmentMeta;
  website?: WebsiteArtifact;
  thumbnail?: ThumbnailArtifact;
  image?: ImageArtifact;
  error?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  saved: boolean;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  bio: string;
  createdAt: string;
}

export interface ConverseResponse {
  reply: string;
  routedTool: AiToolId;
  suggestedTitle?: string;
  website?: WebsiteArtifact;
  thumbnail?: ThumbnailArtifact;
  image?: ImageArtifact;
  attachment?: PdfAttachmentMeta;
}
