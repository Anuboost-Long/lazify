import { digest } from "./scan-fingerprint";

interface Entry {
	version: string;
	facts: unknown;
}

/**
 * Per-file parse results kept between scans, keyed by file and by what the file
 * says, so a refresh parses only the files whose text changed. It holds what one
 * file says by itself (never what the project makes of it), and callers must not
 * change what they get back. Lives in the analysis worker, which keeps it between runs.
 */
export class FactsCache {
	private readonly entries = new Map<string, Entry>();
	private readonly used = new Set<string>();
	hits = 0;
	misses = 0;

	facts<T>(kind: string, path: string, text: string, parse: () => T): T {
		const key = `${kind}:${path}`;
		const version = `${text.length}:${digest(text)}`;
		this.used.add(key);
		const known = this.entries.get(key);
		if (known?.version === version) {
			this.hits++;
			return known.facts as T;
		}
		this.misses++;
		const facts = parse();
		this.entries.set(key, { version, facts });
		return facts;
	}

	/** Forgets files the run that just ended didn't ask for, so deleted files don't pile up. */
	endRun() {
		for (const key of this.entries.keys()) if (!this.used.has(key)) this.entries.delete(key);
		this.used.clear();
	}
}
