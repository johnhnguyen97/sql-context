/**
 * @file Extracts the procedure name and parameters from a T-SQL script.
 */

import { Parameter } from '../../types/index.js';
import { PROCEDURE_HEADER_PATTERN, PARAMETER_PATTERN } from '../patterns.js';

/**
 * Extracts the procedure header, including its name and parameters, from the provided SQL string.
 * This function targets the ALTER/CREATE PROCEDURE statement.
 *
 * @param sql The complete SQL content of the stored procedure.
 * @returns A partial StoredProcedure object containing the name and a list of parameters.
 *          Returns null if no procedure header is found.
 * @example
 * const sql = "ALTER PROCEDURE [dbo].[MyProc] @ID INT, @Name VARCHAR(50) AS BEGIN...";
 * const header = extractProcedureHeader(sql);
 * // header.name -> "[dbo].[MyProc]"
 * // header.parameters -> [{ name: "@ID", type: "INT", ... }, { name: "@Name", ... }]
 */
export function extractProcedureHeader(sql: string): { name: string; parameters: Parameter[] } | null {
    // Reset regex state for global patterns
    PROCEDURE_HEADER_PATTERN.lastIndex = 0;
    const headerMatch = PROCEDURE_HEADER_PATTERN.exec(sql);
    if (!headerMatch) {
        return null;
    }

    const procedureName = headerMatch[2].trim();
    const paramsBlock = headerMatch[3] || '';
    const parameters: Parameter[] = [];

    let paramMatch;
    // Reset regex state for global patterns
    PARAMETER_PATTERN.lastIndex = 0;
    while ((paramMatch = PARAMETER_PATTERN.exec(paramsBlock)) !== null) {
        parameters.push({
            name: paramMatch[1].trim(),
            type: paramMatch[2].trim(),
            defaultValue: paramMatch[3] ? paramMatch[3].trim() : null,
        });
    }

    return {
        name: procedureName,
        parameters,
    };
}
