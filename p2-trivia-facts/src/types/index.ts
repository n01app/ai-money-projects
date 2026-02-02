import { z } from 'zod';
import { CATEGORIES } from '../config/index.js';

// Category Schema
export const categorySchema = z.enum(CATEGORIES);
export type Category = z.infer<typeof categorySchema>;

// Fact Schema
export const factSchema = z.object({
  id: z.string().uuid(),
  category: categorySchema,
  fact: z.string().min(10).max(500),
  source: z.string().optional(),
  tags: z.array(z.string()).default([]),
  difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
  isVerified: z.boolean().default(false),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime().optional(),
  usageCount: z.number().int().nonnegative().default(0),
  lastUsedAt: z.string().datetime().optional(),
});

export type Fact = z.infer<typeof factSchema>;

// Script Schema
export const scriptSchema = z.object({
  id: z.string().uuid(),
  factId: z.string().uuid(),
  hook: z.string().min(5).max(100),
  body: z.string().min(20).max(600),
  callToAction: z.string().max(150).optional(),
  fullScript: z.string(),
  duration: z.number().positive(), // estimated duration in seconds
  wordCount: z.number().int().positive(),
  createdAt: z.string().datetime(),
});

export type Script = z.infer<typeof scriptSchema>;

// Audio Schema
export const audioSchema = z.object({
  id: z.string().uuid(),
  scriptId: z.string().uuid(),
  voiceId: z.string(),
  filePath: z.string(),
  duration: z.number().positive(),
  format: z.string(),
  sampleRate: z.number().int().positive(),
  createdAt: z.string().datetime(),
});

export type Audio = z.infer<typeof audioSchema>;

// Visual Asset Schema
export const visualAssetSchema = z.object({
  id: z.string().uuid(),
  type: z.enum(['image', 'video']),
  source: z.enum(['pexels', 'local', 'generated']),
  sourceId: z.string().optional(),
  url: z.string().url().optional(),
  localPath: z.string().optional(),
  keywords: z.array(z.string()),
  photographer: z.string().optional(),
  photographerUrl: z.string().url().optional(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  duration: z.number().optional(), // for videos
});

export type VisualAsset = z.infer<typeof visualAssetSchema>;

// Video Project Schema
export const videoProjectSchema = z.object({
  id: z.string().uuid(),
  factId: z.string().uuid(),
  scriptId: z.string().uuid(),
  audioId: z.string().uuid(),
  visuals: z.array(visualAssetSchema),
  outputPath: z.string().optional(),
  status: z.enum(['pending', 'processing', 'completed', 'failed']),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fps: z.number().int().positive(),
  duration: z.number().positive(),
  createdAt: z.string().datetime(),
  completedAt: z.string().datetime().optional(),
});

export type VideoProject = z.infer<typeof videoProjectSchema>;

// Database Schema
export const databaseSchema = z.object({
  version: z.string(),
  lastUpdated: z.string().datetime(),
  facts: z.array(factSchema),
  usedFactIds: z.array(z.string().uuid()).default([]),
});

export type Database = z.infer<typeof databaseSchema>;

// Generation Options
export interface FactGenerationOptions {
  category: Category;
  count?: number;
  difficulty?: 'easy' | 'medium' | 'hard';
  excludeIds?: string[];
}

export interface ScriptGenerationOptions {
  style?: 'casual' | 'educational' | 'dramatic';
  includeCallToAction?: boolean;
  targetDuration?: number; // in seconds
}

export interface AudioGenerationOptions {
  voiceId?: string;
  stability?: number;
  similarityBoost?: number;
  style?: number;
}

export interface VideoGenerationOptions {
  width?: number;
  height?: number;
  fps?: number;
  format?: string;
  backgroundMusic?: string;
  textOverlay?: boolean;
}
