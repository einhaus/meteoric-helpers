import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DBMysql } from '../../src/db/mysql.js';
import { generateTypesMysql } from '../../src/db/generateTypesMysql.js';

const url = (() => {
    const value = process.env.METEORIC_MYSQL_TEST_DATABASE_URL;
    const parsed = value ? new URL(value) : null;
    if (
        parsed &&
        (parsed.protocol !== 'mysql:' ||
            !['127.0.0.1', 'localhost'].includes(parsed.hostname) ||
            !/^\/project314_scratch_mh_[a-z0-9_]+$/.test(parsed.pathname))
    ) {
        throw new Error('generateTypesMysql SQL test requires a dedicated loopback project314_scratch_mh_* schema');
    }
    return parsed;
})();

describe.skipIf(!url)('generateTypesMysql foreign-key table scoping on MariaDB', () => {
    let adminDb: ReturnType<typeof DBMysql.getInstance>;
    let db: ReturnType<typeof DBMysql.getInstance>;
    let schemaName = '';
    let tempDir = '';

    beforeAll(async () => {
        const baseSchema = url!.pathname.slice(1);
        const suffix = `_${process.pid}_${Date.now().toString(36)}`;
        schemaName = `${baseSchema.slice(0, 64 - suffix.length)}${suffix}`;
        tempDir = mkdtempSync(path.join(tmpdir(), 'mh-gentypes-'));

        adminDb = DBMysql.getInstance(
            {
                host: url!.hostname,
                port: Number(url!.port || 3306),
                db: 'information_schema',
                user: decodeURIComponent(url!.username),
                password: decodeURIComponent(url!.password),
                connectionLimit: 1,
                logFolder: tempDir
            },
            `mh-gentypes-admin-${process.pid}`
        );
        await adminDb.doQuery({ queryString: `CREATE DATABASE \`${schemaName}\`` });
        db = DBMysql.getInstance(
            {
                host: url!.hostname,
                port: Number(url!.port || 3306),
                db: schemaName,
                user: decodeURIComponent(url!.username),
                password: decodeURIComponent(url!.password),
                connectionLimit: 2,
                logFolder: tempDir
            },
            `mh-gentypes-schema-${process.pid}`
        );
    });

    afterAll(async () => {
        if (db) await db.closeConnection();
        if (adminDb && schemaName) {
            await adminDb.doQuery({ queryString: `DROP DATABASE IF EXISTS \`${schemaName}\`` });
            await adminDb.closeConnection();
        }
        if (tempDir) rmSync(tempDir, { recursive: true, force: true });
    });

    it('scopes referential_constraints by table_name when multiple tables share CONSTRAINT `1`', async () => {
        await db.doQuery({
            queryString: 'CREATE TABLE parent_items (id INT UNSIGNED NOT NULL PRIMARY KEY) ENGINE=InnoDB'
        });
        await db.doQuery({
            queryString: `CREATE TABLE child_cascade (
                parentId INT UNSIGNED NOT NULL PRIMARY KEY,
                CONSTRAINT \`1\` FOREIGN KEY (parentId) REFERENCES parent_items (id) ON DELETE CASCADE ON UPDATE RESTRICT
            ) ENGINE=InnoDB`
        });
        await db.doQuery({
            queryString: `CREATE TABLE child_restrict (
                parentId INT UNSIGNED NOT NULL PRIMARY KEY,
                CONSTRAINT \`1\` FOREIGN KEY (parentId) REFERENCES parent_items (id) ON DELETE RESTRICT ON UPDATE RESTRICT
            ) ENGINE=InnoDB`
        });

        const outputPath = path.join(tempDir, 'DbTypes.ts');
        await generateTypesMysql({
            host: url!.hostname,
            port: Number(url!.port || 3306),
            user: decodeURIComponent(url!.username),
            password: decodeURIComponent(url!.password),
            db: schemaName,
            logFolder: tempDir,
            outputPath
        });

        const generated = readFileSync(outputPath, 'utf8');
        const cascadeSection = generated.slice(
            generated.indexOf('export interface ChildCascadeRow'),
            generated.indexOf('export interface ChildRestrictRow')
        );
        const restrictSection = generated.slice(generated.indexOf('export interface ChildRestrictRow'));

        expect(cascadeSection).toContain(
            'CONSTRAINT `1` FOREIGN KEY (`parentId`) REFERENCES `parent_items` (`id`) ON UPDATE RESTRICT ON DELETE CASCADE'
        );
        expect(cascadeSection).not.toContain('`parentId`, `parentId`');

        expect(restrictSection).toContain(
            'CONSTRAINT `1` FOREIGN KEY (`parentId`) REFERENCES `parent_items` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT'
        );
        expect(restrictSection).not.toContain('`parentId`, `parentId`');
    });
});
