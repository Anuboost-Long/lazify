import { database } from "@/platform/database";
import { execFile } from "@/platform/exec";
import { MIGRATIONS } from "@/shared/lib/db/schema";

import { ELECTRON_SCHEMA_VERSION, ELECTRON_TABLES, readSqliteRows, type ElectronTable } from "./electron-profile";

export interface TableImport {
	source: number;
	inserted: number;
	alreadyPresent: number;
	orphaned: number;
}

export interface DatabaseImportReport {
	backupFolder: string;
	sourceSchemaVersion: number;
	tables: Record<ElectronTable, TableImport>;
	missingAfterImport: string[];
	foreignKeyProblems: number;
	integrity: string;
}

type Row = Record<string, unknown> & { id: string | number };

/**
 * Electron's node:sqlite enforces foreign keys by default, so these rows
 * always have their task there. A database edited outside Lazify might not,
 * and Chain storage enforces them too, so such rows are skipped and counted
 * rather than failing the whole import.
 */
const CHILD_OF_TASK: ReadonlySet<ElectronTable> = new Set(["task_agent_runs", "task_status_events"]);

const keyOf = (row: Row) => `${row.id}`;

/** Events are only numbered, so the same number means another event once both apps have recorded some. */
const eventKeyOf = (row: Row) => JSON.stringify([row.task_id, row.status, row.source, row.created_at]);
const identityOf = (table: ElectronTable) => (table === "task_status_events" ? eventKeyOf : keyOf);

/** The columns to copy: without the number when it is taken, so the events keep their order after what is there. */
function columnsToCopy(table: ElectronTable, names: string[], rows: Row[], existing: Row[]) {
	if (table !== "task_status_events") return names;

	const taken = new Map(existing.map((row) => [keyOf(row), eventKeyOf(row)]));
	const clash = rows.some((row) => taken.has(keyOf(row)) && taken.get(keyOf(row)) !== eventKeyOf(row));

	return clash ? names.filter((name) => name !== "id") : names;
}

async function upgradeBackup(file: string): Promise<number> {
	const [{ user_version: version }] = await readSqliteRows<{ user_version: number }>(file, "PRAGMA user_version");

	if (version > ELECTRON_SCHEMA_VERSION) {
		throw new Error(
			`This backup was written by a newer Lazify (schema ${version}); this version can import up to schema ${ELECTRON_SCHEMA_VERSION}.`,
		);
	}

	for (let step = version; step < MIGRATIONS.length; step += 1) {
		await execFile("sqlite3", [file, `${MIGRATIONS[step]}\nPRAGMA user_version = ${step + 1};`]);
	}

	return version;
}

async function columnsOf(file: string, table: ElectronTable): Promise<string[]> {
	return (await readSqliteRows<{ name: string }>(file, `PRAGMA table_info(${table})`)).map((column) => column.name);
}

export async function importElectronDatabase(backupFolder: string): Promise<DatabaseImportReport> {
	const file = `${backupFolder}/lazify.db`;
	const sourceSchemaVersion = await upgradeBackup(file);
	const storage = await database();

	const sources = new Map<ElectronTable, Row[]>();
	const columns = new Map<ElectronTable, string[]>();
	for (const table of ELECTRON_TABLES) {
		const names = await columnsOf(file, table);
		columns.set(table, names);
		// A damaged database can lack a table; the backup's report names it.
		sources.set(
			table,
			names.length > 0 ? await readSqliteRows<Row>(file, `SELECT * FROM ${table} ORDER BY rowid`) : [],
		);
	}

	const tables = {} as Record<ElectronTable, TableImport>;
	const taskIds = new Set([
		...(sources.get("tasks") ?? []).map(keyOf),
		...(await storage.query<Row>("SELECT id FROM tasks")).map(keyOf),
	]);

	await storage.transaction(async (tx) => {
		for (const table of ELECTRON_TABLES) {
			const all = sources.get(table) ?? [];
			const rows = CHILD_OF_TASK.has(table) ? all.filter((row) => taskIds.has(`${row.task_id as string}`)) : all;
			const existing = table === "task_status_events" ? await tx.query<Row>(`SELECT * FROM ${table}`) : [];
			const recorded = new Set(existing.map(eventKeyOf));
			const names = columnsToCopy(table, columns.get(table) ?? [], rows, existing);
			const statement = `INSERT OR IGNORE INTO ${table} (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`;
			let inserted = 0;

			for (const row of rows) {
				if (recorded.has(eventKeyOf(row))) continue;

				const { rowsAffected } = await tx.execute(
					statement,
					names.map((name) => row[name] ?? null),
				);
				inserted += rowsAffected;
			}

			tables[table] = {
				source: all.length,
				inserted,
				alreadyPresent: rows.length - inserted,
				orphaned: all.length - rows.length,
			};
		}

		await tx.execute(
			"INSERT INTO electron_imports (backup_folder, source_schema_version, imported_at, counts) VALUES (?, ?, ?, ?)",
			[backupFolder, sourceSchemaVersion, new Date().toISOString(), JSON.stringify(tables)],
		);
	});

	const missingAfterImport: string[] = [];
	for (const table of ELECTRON_TABLES) {
		const identity = identityOf(table);
		const present = new Set((await storage.query<Row>(`SELECT * FROM ${table}`)).map(identity));
		for (const row of sources.get(table) ?? []) {
			const orphan = CHILD_OF_TASK.has(table) && !taskIds.has(`${row.task_id as string}`);
			if (!orphan && !present.has(identity(row))) missingAfterImport.push(`${table}:${keyOf(row)}`);
		}
	}

	const foreignKeyProblems = (await storage.query("PRAGMA foreign_key_check")).length;
	const [{ integrity_check: integrity }] = await storage.query<{ integrity_check: string }>("PRAGMA integrity_check");

	return { backupFolder, sourceSchemaVersion, tables, missingAfterImport, foreignKeyProblems, integrity };
}
