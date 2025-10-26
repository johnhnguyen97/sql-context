/**
 * @file Extracts variable declarations from a T-SQL script.
 */

import { Variable } from '../../types/index.js';
import { DECLARE_PATTERN } from '../patterns.js';

/**
 * Extracts all declared variables (DECLARE @var type) from the given SQL script.
 * It identifies variable names, types, and optional default values.
 *
 * @param sql The SQL content to parse.
 * @returns An array of Variable objects, each representing a declared variable.
 * @example
 * const sql = "DECLARE @MyVar INT = 10; DECLARE @Name VARCHAR(MAX);";
 * const variables = extractVariables(sql);
 * // variables -> [{ name: "@MyVar", type: "INT", defaultValue: "= 10" }, { name: "@Name", ... }]
 */
export function extractVariables(sql: string): Variable[] {
    const variables: Variable[] = [];
    let match;

    // Reset regex state for global patterns
    DECLARE_PATTERN.lastIndex = 0;
    while ((match = DECLARE_PATTERN.exec(sql)) !== null) {
        const varName = match[1].trim();
        const varType = match[2].trim();
        const defaultValue = match[3] ? match[3].trim() : null;

        // Avoid adding duplicates, which can happen if parsing different sections of the same script
        if (!variables.some(v => v.name === varName)) {
            variables.push({
                name: varName,
                type: varType,
                defaultValue: defaultValue,
                isDynamic: varType.toUpperCase().includes('NVARCHAR(MAX)'),
            });
        }
    }

    return variables;
}
