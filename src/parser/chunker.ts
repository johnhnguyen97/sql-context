/**
 * @file Implements the semantic chunking engine for T-SQL stored procedures.
 */

import { ParsedProcedure, Chunk } from '../types/index.js';
import { CTEDependencyGraph } from './cte-dependency-graph.js';

const CHUNK_SIZE = 50; // Max lines per chunk
const OVERLAP_LINES = 15; // 30% overlap (30% of 50)

/**
 * Generates semantic and fixed-size chunks from a parsed stored procedure.
 * The strategy is to first extract semantic blocks (metadata, CTEs, dynamic SQL)
 * and then apply a sliding window to the remaining code.
 */
export class ChunkGenerator {
    private procedure: ParsedProcedure;
    private lines: string[];

    /**
     * @param procedure The fully parsed stored procedure object.
     */
    constructor(procedure: ParsedProcedure) {
        this.procedure = procedure;
        this.lines = procedure.fullText.split('\n');
    }

    /**
     * Main method to generate all chunks for the stored procedure.
     *
     * The process is as follows:
     * 1. Create a single metadata chunk summarizing the procedure.
     * 2. Create a semantic chunk for each CTE, ordered by dependency.
     * 3. Create a semantic chunk for each dynamic SQL block.
     * 4. Identify all lines covered by these semantic chunks.
     * 5. Apply a sliding window with overlap to chunk the remaining lines.
     * 6. Return a single, ordered list of all chunks.
     *
     * Note: The "top 5 most relevant chunks" is a search-time concern. This
     * generator's responsibility is to create all possible chunks for indexing.
     *
     * @returns An array of all generated `Chunk` objects.
     */
    public generateChunks(): Chunk[] {
        const metadataChunk = this.createMetadataChunk();
        const cteChunks = this.createCTEChunks();
        const dynamicSqlChunks = this.createDynamicSQLChunks();

        const semanticChunks = [...cteChunks, ...dynamicSqlChunks];

        // Create a bitmask to track which lines are already part of a semantic chunk.
        const chunkedLines = new Array(this.lines.length).fill(false);
        semanticChunks.forEach(chunk => {
            for (let i = chunk.startLine; i <= chunk.endLine; i++) {
                if (i < chunkedLines.length) {
                    chunkedLines[i] = true;
                }
            }
        });

        const remainingCodeChunks = this.createRemainingCodeChunks(chunkedLines);

        // Combine all chunks and assign final indices.
        const allChunks = [metadataChunk, ...semanticChunks, ...remainingCodeChunks]
            .sort((a, b) => a.startLine - b.startLine)
            .map((chunk, index) => ({ ...chunk, chunkIndex: index }));

        return allChunks;
    }

    /**
     * Creates the first chunk (Chunk 0), which contains a summary of the procedure.
     */
    private createMetadataChunk(): Chunk {
        const metadataContent = `
Procedure: ${this.procedure.name}
File: ${this.procedure.filePath}
Parameters: ${this.procedure.parameters.map(p => `${p.name} ${p.dataType}`).join(', ') || 'None'}
Tables Referenced: ${[...new Set(this.procedure.tableReferences.map(t => t.tableName))].join(', ') || 'None'}
Procedures Called: ${[...new Set(this.procedure.procedureCalls.map(p => p.procedureName))].join(', ') || 'None'}
Description: ${this.procedure.metadata.description || 'N/A'}
        `.trim();

        return {
            procedureName: this.procedure.name,
            filePath: this.procedure.filePath,
            chunkType: 'metadata',
            chunkIndex: 0, // Will be finalized at the end
            content: metadataContent,
            startLine: this.procedure.startLine,
            endLine: this.procedure.startLine, // Metadata represents the whole, but starts at the top.
            metadata: {
                tables: [...new Set(this.procedure.tableReferences.map(t => t.tableName))],
                procedures: [...new Set(this.procedure.procedureCalls.map(p => p.procedureName))],
                variables: this.procedure.variables.map(v => v.name),
                operations: [],
            },
        };
    }

    /**
     * Creates a semantic chunk for each CTE, sorted by dependency.
     */
    private createCTEChunks(): Chunk[] {
        const graph = new CTEDependencyGraph(this.procedure.ctes);
        const sortedCTEs = graph.getSortedCTEs();

        return sortedCTEs.map(cte => {
            const content = this.lines.slice(cte.startLine || 0, (cte.endLine || 0) + 1).join('\n');
            return {
                procedureName: this.procedure.name,
                filePath: this.procedure.filePath,
                chunkType: 'cte' as const,
                chunkIndex: 0, // Placeholder
                content: content,
                startLine: cte.startLine || 0,
                endLine: cte.endLine || 0,
                metadata: {
                    tables: [], // This could be enhanced to parse tables from the CTE query itself.
                    procedures: [],
                    variables: [cte.name],
                    operations: ['CTE'],
                }
            };
        });
    }

    /**
     * Creates a semantic chunk for each block of dynamic SQL.
     */
    private createDynamicSQLChunks(): Chunk[] {
        if (!this.procedure.dynamicSQLs) {
            return [];
        }

        return this.procedure.dynamicSQLs.map(ds => {
            return {
                procedureName: this.procedure.name,
                filePath: this.procedure.filePath,
                chunkType: 'block' as const,
                chunkIndex: 0, // Placeholder
                content: ds.content,
                startLine: ds.startLine || 0,
                endLine: ds.endLine || 0,
                metadata: {
                    tables: [], // Placeholder, could be inferred from context
                    procedures: [],
                    variables: [ds.variableName],
                    operations: ['Dynamic SQL'],
                }
            };
        });
    }

    /**
     * Applies a sliding window algorithm to chunk any code not already covered
     * by a semantic chunk (CTE, dynamic SQL).
     * @param chunkedLines A boolean array indicating which lines are already chunked.
     */
    private createRemainingCodeChunks(chunkedLines: boolean[]): Chunk[] {
        const remainingChunks: Chunk[] = [];

        for (let i = 0; i < this.lines.length; i++) {
            if (!chunkedLines[i]) {
                const chunkStartLine = i;
                const chunkEndLine = Math.min(i + CHUNK_SIZE - 1, this.lines.length - 1);

                const content = this.lines.slice(chunkStartLine, chunkEndLine + 1).join('\n');

                if (content.trim()) { // Avoid creating empty chunks
                    remainingChunks.push({
                        procedureName: this.procedure.name,
                        filePath: this.procedure.filePath,
                        chunkType: 'block' as const,
                        chunkIndex: 0, // Placeholder
                        content: content,
                        startLine: chunkStartLine,
                        endLine: chunkEndLine,
                        metadata: { tables: [], procedures: [], variables: [], operations: [] } // Metadata can be enhanced later
                    });
                }

                // Advance the loop counter based on the step size (chunk size - overlap)
                i += (CHUNK_SIZE - OVERLAP_LINES - 1);
            }
        }

        return remainingChunks;
    }
}
