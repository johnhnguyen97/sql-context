/**
 * @file Main T-SQL parser class that orchestrates the extraction process.
 */

import { ParsedProcedure } from '../types/index.js';
import { extractProcedureHeader } from './extractors/procedure-header.js';
import { extractVariables } from './extractors/variable-extractor.js';
import { extractCTEs } from './extractors/cte-extractor.js';
import { extractDynamicSQL } from './extractors/dynamic-sql-extractor.js';

/**
 * A mutable context to hold the state of the parsing process. It is created
 * by the main parser and passed to each extractor in the pipeline, which in
 * turn populates it with extracted data.
 */
export class ParseContext {
    constructor(public sql: string) {}

    procedure: Partial<ParsedProcedure> = {};
    errors: string[] = [];
}

/**
 * A T-SQL parser designed to handle complex, real-world stored procedures.
 * It uses a pipeline of ordered, specialized extractors to deconstruct the SQL
 * script into a structured `ParseResult` object.
 */
export class TSQLParser {
    /**
     * The ordered pipeline of extractor functions. The order is critical:
     * 1. Header: Must be first to identify the procedure.
     * 2. Variables: Needed to identify dynamic SQL variables.
     * 3. Dynamic SQL: Must run before CTEs to extract their content.
     * 4. CTEs: Can then parse CTEs from both static and dynamic SQL.
     */
    private extractorPipeline = [
        this.runProcedureHeaderExtractor,
        this.runVariableExtractor,
        this.runDynamicSqlExtractor,
        this.runCteExtractor,
    ];

    /**
     * Parses a T-SQL stored procedure script into a structured format.
     *
     * @param sql The raw T-SQL script to parse.
     * @returns A `ParseResult` object containing the structured procedure data
     *          and a list of any errors encountered during parsing.
     */
    public parse(sql: string): ParsedProcedure {
        // Pre-process SQL: remove block comments and normalize line endings for consistent regex matching.
        const cleanedSql = sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\r\n/g, '\n');
        const context = new ParseContext(cleanedSql);

        try {
            for (const extractor of this.extractorPipeline) {
                extractor.call(this, context);
            }
        } catch (error: any) {
            context.errors.push(`A critical error occurred during the parsing pipeline: ${error.message}`);
            // Attempt a graceful fallback if the main pipeline fails catastrophically.
            this.runFallbackParse(context);
        }

        return this.buildResult(context);
    }

    private runProcedureHeaderExtractor(context: ParseContext): void {
        try {
            const header = extractProcedureHeader(context.sql);
            if (header) {
                context.procedure.name = header.name;
                context.procedure.parameters = header.parameters;
            } else {
                context.errors.push('Failed to extract procedure header. Check if it is a valid ALTER/CREATE PROCEDURE statement.');
            }
        } catch (e: any) {
            context.errors.push(`Error in procedure header extractor: ${e.message}`);
        }
    }

    private runVariableExtractor(context: ParseContext): void {
        try {
            context.procedure.variables = extractVariables(context.sql);
        } catch (e: any) {
            context.errors.push(`Error in variable extractor: ${e.message}`);
        }
    }

    private runCteExtractor(context: ParseContext): void {
        try {
            // Extract CTEs from the main script body
            const mainCtes = extractCTEs(context.sql);

            // Extract CTEs from the content of each dynamic SQL variable
            const dynamicCtes = context.procedure.dynamicSQLs?.flatMap((ds: any) => extractCTEs(ds.content)) || [];

            // Combine and de-duplicate
            const allCtes = [...mainCtes, ...dynamicCtes];
            context.procedure.ctes = allCtes.filter((cte, index, self) =>
                index === self.findIndex((c) => c.name === cte.name)
            );
        } catch (e: any) {
            context.errors.push(`Error in CTE extractor: ${e.message}`);
        }
    }

    private runDynamicSqlExtractor(context: ParseContext): void {
        try {
            context.procedure.dynamicSQLs = extractDynamicSQL(context.sql);
        } catch (e: any) {
            context.errors.push(`Error in dynamic SQL extractor: ${e.message}`);
        }
    }

    /**
     * A minimal fallback parser for when the main pipeline fails. This ensures
     * that we can at least return the procedure's name if possible.
     */
    private runFallbackParse(context: ParseContext): void {
        if (!context.procedure.name) {
             try {
                const header = extractProcedureHeader(context.sql);
                if (header) {
                    context.procedure.name = header.name;
                    context.procedure.parameters = header.parameters;
                }
             } catch (e) {
                // Fallback failed, add a generic error.
                context.errors.push('Fallback parser also failed to identify the procedure header.');
             }
        }
    }

    /**
     * Constructs the final ParseResult from the populated context.
     */
    private buildResult(context: ParseContext): ParsedProcedure {
        return {
            name: context.procedure.name || 'Unknown',
            filePath: '',
            fullText: context.sql,
            parameters: context.procedure.parameters || [],
            variables: context.procedure.variables || [],
            tableReferences: [],
            procedureCalls: [],
            ctes: context.procedure.ctes || [],
            tempTables: [],
            blocks: [],
            errorHandlers: [],
            startLine: 1,
            endLine: context.sql.split('\n').length,
            metadata: {
                comments: []
            }
        } as ParsedProcedure;
    }
}
