/**
 * @file Extracts Common Table Expressions (CTEs) from a T-SQL script.
 */

import { CTE } from '../../types/index.js';
import { CTE_PATTERN, INDIVIDUAL_CTE_PATTERN } from '../patterns.js';

/**
 * Extracts all Common Table Expressions (CTEs) from a given SQL script.
 * This function handles complex scripts where CTEs might be defined in the main body
 * or within dynamic SQL strings.
 *
 * @param sql The full SQL content to analyze.
 * @returns An array of CTE objects, each containing the CTE's name and its query.
 * @example
 * const sql = "WITH MyCTE AS (SELECT * FROM Table) SELECT * FROM MyCTE;";
 * const ctes = extractCTEs(sql);
 * // ctes -> [{ name: "MyCTE", query: "SELECT * FROM Table" }]
 */
export function extractCTEs(sql: string): CTE[] {
    const ctes: CTE[] = [];
    let match;

    // This pattern finds all 'WITH' clauses that are followed by a CTE definition.
    CTE_PATTERN.lastIndex = 0;
    while ((match = CTE_PATTERN.exec(sql)) !== null) {
        // The first capturing group in CTE_PATTERN is the entire block of CTEs.
        const cteBlock = match[1];

        let individualCteMatch;
        // This pattern breaks the block into individual CTEs.
        INDIVIDUAL_CTE_PATTERN.lastIndex = 0;
        while ((individualCteMatch = INDIVIDUAL_CTE_PATTERN.exec(cteBlock)) !== null) {
            const cteName = individualCteMatch[1].trim();
            // The second group is the CTE's query body.
            const cteQuery = individualCteMatch[2].trim();

            if (cteName && cteQuery && !ctes.some(c => c.name === cteName)) {
                ctes.push({
                    name: cteName,
                    query: cteQuery,
                });
            }
        }
    }

    return ctes;
}
