/**
 * @file Extracts dynamic SQL statements and template placeholders from a T-SQL script.
 */

import { DynamicSQL, TemplatePlaceholder } from '../../types/index.js';
import { DYNAMIC_SQL_VARIABLE_PATTERN, TEMPLATE_PLACEHOLDER_PATTERN } from '../patterns.js';

/**
 * Extracts dynamic SQL variables (e.g., @SQL01), reconstructs their content,
 * and identifies any template placeholders within them.
 *
 * @param sql The full SQL content of the stored procedure.
 * @returns An array of DynamicSQL objects, each representing a dynamic query.
 * @example
 * const sql = "DECLARE @SQL NVARCHAR(MAX); SET @SQL = 'SELECT * FROM /*__TABLE__* /';";
 * const dynamicSQLs = extractDynamicSQL(sql);
 * // dynamicSQLs -> [{ variableName: "@SQL", content: "SELECT * FROM /*__TABLE__* /", placeholders: [...] }]
 */
export function extractDynamicSQL(sql: string): DynamicSQL[] {
    const dynamicSQLs: DynamicSQL[] = [];
    let match;

    // 1. Find all variables declared as NVARCHAR(MAX)
    const declaredVariables = new Set<string>();
    DYNAMIC_SQL_VARIABLE_PATTERN.lastIndex = 0;
    while((match = DYNAMIC_SQL_VARIABLE_PATTERN.exec(sql)) !== null) {
        // Add with @ prefix since match[1] captures just the name (e.g., "SQL01")
        declaredVariables.add('@' + match[1]);
    }

    // 2. For each dynamic variable, find all assignments and concatenate them
    declaredVariables.forEach(variableName => {
        const placeholders: TemplatePlaceholder[] = [];
        let fullQuery = '';

        // This regex specifically finds patterns like: SET @Var = @Var + '...'
        // It's crucial for reconstructing the full dynamic SQL string.
        // IMPORTANT: Reset lastIndex before each use to avoid infinite loops
        const escapedVarName = variableName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const assignmentPattern = new RegExp(`SET\\s+(${escapedVarName})\\s*=\\s*(?:${escapedVarName}\\s*\\+\\s*)?'([\\s\\S]*?)'`, 'gi');

        assignmentPattern.lastIndex = 0;
        while ((match = assignmentPattern.exec(sql)) !== null) {
            // Group 2 captures the string literal being assigned/concatenated
            fullQuery += match[2];
        }

        // 3. If content was found, extract placeholders from the reconstructed query
        if (fullQuery) {
            let placeholderMatch: RegExpExecArray | null;
            TEMPLATE_PLACEHOLDER_PATTERN.lastIndex = 0;
            while ((placeholderMatch = TEMPLATE_PLACEHOLDER_PATTERN.exec(fullQuery)) !== null) {
                if (!placeholders.some(p => p.name === placeholderMatch![1])) {
                    placeholders.push({
                        placeholder: placeholderMatch[0],
                        name: placeholderMatch[1],
                    });
                }
            }

            dynamicSQLs.push({
                variableName: variableName,
                content: fullQuery,
                placeholders,
            });
        }
    });

    return dynamicSQLs;
}
