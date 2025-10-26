/**
 * @file Implements a dependency graph for T-SQL Common Table Expressions (CTEs)
 * to enable topological sorting.
 */

import { CTE } from '../types/index.js';

/**
 * Represents and analyzes the dependency graph of CTEs within a stored procedure.
 * This is used to determine the correct order for semantic chunking, ensuring that
 * a CTE chunk appears before any other chunks that depend on it.
 */
export class CTEDependencyGraph {
    private adj: Map<string, string[]> = new Map();
    private inDegree: Map<string, number> = new Map();
    private cteMap: Map<string, CTE> = new Map();

    /**
     * Initializes the graph with all CTEs found in a procedure.
     * @param ctes An array of CTE objects extracted by the parser.
     */
    constructor(private ctes: CTE[]) {
        this.ctes.forEach(cte => {
            // Sanitize CTE names that might be captured with brackets
            const cleanName = cte.name.replace(/[\[\]]/g, '');
            this.cteMap.set(cleanName, cte);
            this.adj.set(cleanName, []);
            this.inDegree.set(cleanName, 0);
        });
    }

    /**
     * Builds the adjacency list representation of the dependency graph.
     * It iterates through each CTE and checks its query body for references
     * to other CTEs.
     */
    public buildGraph(): void {
        const cteNames = Array.from(this.cteMap.keys());

        for (const cteName of cteNames) {
            const cte = this.cteMap.get(cteName)!;
            for (const otherCteName of cteNames) {
                if (cteName === otherCteName) continue;

                // A simple but effective regex to find references to other CTEs.
                // It looks for the other CTE's name as a whole word, avoiding partial matches.
                const referencePattern = new RegExp(`\\b${otherCteName}\\b`, 'i');
                if (referencePattern.test(cte.query)) {
                    // If `cte` references `otherCteName`, it means `otherCteName` is a dependency of `cte`.
                    // The edge goes from the dependency to the dependent.
                    this.adj.get(otherCteName)!.push(cteName);
                    this.inDegree.set(cteName, (this.inDegree.get(cteName) || 0) + 1);
                }
            }
        }
    }

    /**
     * Performs a topological sort on the CTEs using Kahn's algorithm.
     * This provides an ordering where each CTE comes after all of its dependencies.
     * @returns An array of CTE objects sorted in dependency order. If a cycle is
     *          detected (which is invalid in T-SQL), it returns a partially
     *          sorted list and logs an error.
     */
    public getSortedCTEs(): CTE[] {
        this.buildGraph();
        const queue: string[] = [];
        this.inDegree.forEach((degree, name) => {
            if (degree === 0) {
                queue.push(name);
            }
        });

        const sorted: CTE[] = [];
        while (queue.length > 0) {
            const u = queue.shift()!;
            const cteObject = this.cteMap.get(u);
            if (cteObject) {
                sorted.push(cteObject);
            }

            for (const v of this.adj.get(u) || []) {
                this.inDegree.set(v, (this.inDegree.get(v) || 1) - 1);
                if (this.inDegree.get(v) === 0) {
                    queue.push(v);
                }
            }
        }

        if (sorted.length !== this.ctes.length) {
            // This indicates a cycle, which is invalid for SQL CTEs.
            // For robustness, we return the remaining CTEs at the end so they are not lost.
            console.warn('Cycle detected in CTE dependencies or some CTEs could not be sorted.');
            const unsorterd = this.ctes.filter(c => !sorted.find(s => s.name === c.name));
            return [...sorted, ...unsorterd];
        }

        return sorted;
    }
}
