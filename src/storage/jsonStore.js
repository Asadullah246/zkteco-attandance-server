const fs = require('fs');
const path = require('path');
const config = require('../config');
const logger = require('../utils/logger').child('STORE');

/**
 * JSON File Store — lightweight, atomic, database-replaceable.
 *
 * Each "collection" is a JSON file in the data directory.
 * Files contain an array of objects with an `id` field.
 */
class JsonStore {
  constructor() {
    this.dataDir = path.resolve(config.dataDir);
    this._ensureDir(this.dataDir);
  }

  // ──────────────────────── Private helpers ────────────────────────

  _ensureDir(dir) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      logger.info(`Created data directory: ${dir}`);
    }
  }

  _filePath(collection) {
    return path.join(this.dataDir, `${collection}.json`);
  }

  /**
   * Read a collection from disk. Returns [] if the file doesn't exist yet.
   */
  _read(collection) {
    const fp = this._filePath(collection);
    if (!fs.existsSync(fp)) return [];

    try {
      const raw = fs.readFileSync(fp, 'utf-8');
      return JSON.parse(raw);
    } catch (err) {
      logger.error(`Failed to read ${fp}:`, err.message);
      return [];
    }
  }

  /**
   * Atomic write: write to a temp file first, then rename.
   * Prevents data corruption on crash.
   */
  _write(collection, data) {
    const fp = this._filePath(collection);
    const tmp = `${fp}.tmp`;

    try {
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
      fs.renameSync(tmp, fp);
    } catch (err) {
      logger.error(`Failed to write ${fp}:`, err.message);
      // Clean up temp file if rename failed
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      throw err;
    }
  }

  // ──────────────────────── Public API ────────────────────────

  /**
   * Get all records from a collection.
   * @param {string} collection — file name without .json
   * @returns {Array<Object>}
   */
  findAll(collection) {
    return this._read(collection);
  }

  /**
   * Find a single record by ID.
   * @param {string} collection
   * @param {string} id
   * @returns {Object|null}
   */
  findById(collection, id) {
    const data = this._read(collection);
    return data.find((item) => item.id === id) || null;
  }

  /**
   * Find records matching a predicate function.
   * @param {string} collection
   * @param {Function} predicate — (item) => boolean
   * @returns {Array<Object>}
   */
  findWhere(collection, predicate) {
    return this._read(collection).filter(predicate);
  }

  /**
   * Append a single record to a collection. Auto-generates createdAt.
   * @param {string} collection
   * @param {Object} record — must have an `id` field
   * @returns {Object} the inserted record
   */
  create(collection, record) {
    const data = this._read(collection);
    const enriched = { ...record, createdAt: record.createdAt || new Date().toISOString() };
    data.push(enriched);
    this._write(collection, data);
    logger.debug(`Created record in ${collection}: ${enriched.id}`);
    return enriched;
  }

  /**
   * Append many records at once (batch insert).
   * @param {string} collection
   * @param {Array<Object>} records
   * @returns {number} count of inserted records
   */
  createMany(collection, records) {
    if (!records.length) return 0;
    const data = this._read(collection);
    const now = new Date().toISOString();
    for (const rec of records) {
      data.push({ ...rec, createdAt: rec.createdAt || now });
    }
    this._write(collection, data);
    logger.debug(`Inserted ${records.length} records into ${collection}`);
    return records.length;
  }

  /**
   * Update a record by ID (shallow merge).
   * @param {string} collection
   * @param {string} id
   * @param {Object} updates — fields to merge
   * @returns {Object|null} updated record, or null if not found
   */
  update(collection, id, updates) {
    const data = this._read(collection);
    const index = data.findIndex((item) => item.id === id);
    if (index === -1) return null;

    data[index] = { ...data[index], ...updates, updatedAt: new Date().toISOString() };
    this._write(collection, data);
    logger.debug(`Updated record in ${collection}: ${id}`);
    return data[index];
  }

  /**
   * Remove a record by ID.
   * @param {string} collection
   * @param {string} id
   * @returns {boolean} true if removed, false if not found
   */
  remove(collection, id) {
    const data = this._read(collection);
    const filtered = data.filter((item) => item.id !== id);
    if (filtered.length === data.length) return false;

    this._write(collection, filtered);
    logger.debug(`Removed record from ${collection}: ${id}`);
    return true;
  }

  /**
   * Replace the entire collection content.
   * Use sparingly — mainly for queue operations.
   * @param {string} collection
   * @param {Array<Object>} data
   */
  replaceAll(collection, data) {
    this._write(collection, data);
  }

  /**
   * Count records in a collection.
   * @param {string} collection
   * @returns {number}
   */
  count(collection) {
    return this._read(collection).length;
  }
}

module.exports = new JsonStore();
