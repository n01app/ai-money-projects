import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import { fileURLToPath } from 'url';
import { Database, Fact, Category, databaseSchema, factSchema } from '../types/index.js';
import { readJSON, writeJSON, fileExists, logger, pickRandom } from '../utils/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATABASE_PATH = path.join(__dirname, 'facts.json');

/**
 * FactDatabase - Manages the facts database with CRUD operations
 */
export class FactDatabase {
  private data: Database | null = null;
  private dbPath: string;

  constructor(dbPath: string = DATABASE_PATH) {
    this.dbPath = dbPath;
  }

  /**
   * Loads the database from disk
   */
  async load(): Promise<void> {
    try {
      if (await fileExists(this.dbPath)) {
        const rawData = await readJSON<Database>(this.dbPath);
        this.data = databaseSchema.parse(rawData);
        logger.info(`Database loaded: ${this.data.facts.length} facts`);
      } else {
        this.data = this.createEmptyDatabase();
        await this.save();
        logger.info('Created new empty database');
      }
    } catch (error) {
      logger.error('Failed to load database', error as Error);
      throw error;
    }
  }

  /**
   * Saves the database to disk
   */
  async save(): Promise<void> {
    if (!this.data) {
      throw new Error('Database not loaded');
    }

    this.data.lastUpdated = new Date().toISOString();
    await writeJSON(this.dbPath, this.data);
    logger.debug('Database saved');
  }

  /**
   * Creates an empty database structure
   */
  private createEmptyDatabase(): Database {
    return {
      version: '1.0.0',
      lastUpdated: new Date().toISOString(),
      facts: [],
      usedFactIds: [],
    };
  }

  /**
   * Ensures database is loaded before operations
   */
  private ensureLoaded(): void {
    if (!this.data) {
      throw new Error('Database not loaded. Call load() first.');
    }
  }

  /**
   * Gets all facts
   */
  getAllFacts(): Fact[] {
    this.ensureLoaded();
    return this.data!.facts;
  }

  /**
   * Gets facts by category
   */
  getFactsByCategory(category: Category): Fact[] {
    this.ensureLoaded();
    return this.data!.facts.filter((f) => f.category === category);
  }

  /**
   * Gets a fact by ID
   */
  getFactById(id: string): Fact | undefined {
    this.ensureLoaded();
    return this.data!.facts.find((f) => f.id === id);
  }

  /**
   * Gets random unused facts
   */
  getRandomUnusedFacts(count: number = 1, category?: Category): Fact[] {
    this.ensureLoaded();
    
    let available = this.data!.facts.filter(
      (f) => !this.data!.usedFactIds.includes(f.id)
    );

    if (category) {
      available = available.filter((f) => f.category === category);
    }

    if (available.length === 0) {
      // Reset used facts if all have been used
      logger.info('All facts used, resetting...');
      this.data!.usedFactIds = [];
      available = category
        ? this.data!.facts.filter((f) => f.category === category)
        : this.data!.facts;
    }

    return pickRandom(available, Math.min(count, available.length));
  }

  /**
   * Marks a fact as used
   */
  async markFactUsed(factId: string): Promise<void> {
    this.ensureLoaded();
    
    const fact = this.getFactById(factId);
    if (!fact) {
      throw new Error(`Fact not found: ${factId}`);
    }

    fact.usageCount++;
    fact.lastUsedAt = new Date().toISOString();
    
    if (!this.data!.usedFactIds.includes(factId)) {
      this.data!.usedFactIds.push(factId);
    }

    await this.save();
  }

  /**
   * Adds a new fact to the database
   */
  async addFact(
    factData: Omit<Fact, 'id' | 'createdAt' | 'usageCount'>
  ): Promise<Fact> {
    this.ensureLoaded();

    const newFact: Fact = {
      id: uuidv4(),
      createdAt: new Date().toISOString(),
      usageCount: 0,
      ...factData,
    };

    const validated = factSchema.parse(newFact);
    this.data!.facts.push(validated);
    await this.save();

    logger.info(`Added new fact: ${validated.id}`);
    return validated;
  }

  /**
   * Adds multiple facts to the database
   */
  async addFacts(
    factsData: Omit<Fact, 'id' | 'createdAt' | 'usageCount'>[]
  ): Promise<Fact[]> {
    this.ensureLoaded();

    const newFacts: Fact[] = factsData.map((factData) => ({
      id: uuidv4(),
      createdAt: new Date().toISOString(),
      usageCount: 0,
      ...factData,
    }));

    const validated = newFacts.map((f) => factSchema.parse(f));
    this.data!.facts.push(...validated);
    await this.save();

    logger.info(`Added ${validated.length} new facts`);
    return validated;
  }

  /**
   * Updates an existing fact
   */
  async updateFact(id: string, updates: Partial<Fact>): Promise<Fact> {
    this.ensureLoaded();

    const index = this.data!.facts.findIndex((f) => f.id === id);
    if (index === -1) {
      throw new Error(`Fact not found: ${id}`);
    }

    const updated = {
      ...this.data!.facts[index],
      ...updates,
      id, // Prevent ID change
      updatedAt: new Date().toISOString(),
    };

    const validated = factSchema.parse(updated);
    this.data!.facts[index] = validated;
    await this.save();

    logger.info(`Updated fact: ${id}`);
    return validated;
  }

  /**
   * Deletes a fact from the database
   */
  async deleteFact(id: string): Promise<void> {
    this.ensureLoaded();

    const index = this.data!.facts.findIndex((f) => f.id === id);
    if (index === -1) {
      throw new Error(`Fact not found: ${id}`);
    }

    this.data!.facts.splice(index, 1);
    this.data!.usedFactIds = this.data!.usedFactIds.filter((uid) => uid !== id);
    await this.save();

    logger.info(`Deleted fact: ${id}`);
  }

  /**
   * Gets database statistics
   */
  getStats(): {
    totalFacts: number;
    usedFacts: number;
    byCategory: Record<string, number>;
    byDifficulty: Record<string, number>;
  } {
    this.ensureLoaded();

    const byCategory: Record<string, number> = {};
    const byDifficulty: Record<string, number> = {};

    for (const fact of this.data!.facts) {
      byCategory[fact.category] = (byCategory[fact.category] || 0) + 1;
      byDifficulty[fact.difficulty] = (byDifficulty[fact.difficulty] || 0) + 1;
    }

    return {
      totalFacts: this.data!.facts.length,
      usedFacts: this.data!.usedFactIds.length,
      byCategory,
      byDifficulty,
    };
  }

  /**
   * Searches facts by text
   */
  searchFacts(query: string): Fact[] {
    this.ensureLoaded();

    const lowercaseQuery = query.toLowerCase();
    return this.data!.facts.filter(
      (fact) =>
        fact.fact.toLowerCase().includes(lowercaseQuery) ||
        fact.tags.some((tag) => tag.toLowerCase().includes(lowercaseQuery))
    );
  }

  /**
   * Resets usage statistics
   */
  async resetUsage(): Promise<void> {
    this.ensureLoaded();

    this.data!.usedFactIds = [];
    for (const fact of this.data!.facts) {
      fact.usageCount = 0;
      fact.lastUsedAt = undefined;
    }

    await this.save();
    logger.info('Reset all usage statistics');
  }
}

// Singleton instance
let dbInstance: FactDatabase | null = null;

/**
 * Gets the singleton database instance
 */
export async function getDatabase(): Promise<FactDatabase> {
  if (!dbInstance) {
    dbInstance = new FactDatabase();
    await dbInstance.load();
  }
  return dbInstance;
}

export default FactDatabase;
