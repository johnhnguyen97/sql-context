// T-SQL Pattern Definitions for Parsing
// Supports: Procedures, CTEs, Dynamic SQL, OPENQUERY, Parameters, etc.

/**
 * Regex patterns for T-SQL elements
 * Updated to handle complex scenarios like SSRS_Item_Status_Ver5
 */

// Stored Procedure Patterns
export const PROCEDURE_PATTERN = /(?:CREATE|ALTER)\s+PROCEDURE\s+(?:\[?[^\]]+\]?\.)?(\[?[^\s\]]+\]?)/gi;
export const PROCEDURE_HEADER_PATTERN = /(?:CREATE|ALTER)\s+PROCEDURE\s+((?:\[?[^\]]+\]?\.)?(\[?[^\s\]]+\]?))([\s\S]*?)(?=AS\s+BEGIN|AS\s*\n\s*BEGIN)/gi;

// Parameter Patterns
export const PARAMETER_PATTERN = /@(\w+)\s+([\w\(\),\s]+?)(?:\s*=\s*([^,\n]+?))?(?:\s*,|\s*(?=AS|$))/gi;
export const OUTPUT_PARAMETER_PATTERN = /@(\w+)\s+([\w\(\),\s]+?)\s+(?:OUTPUT|OUT)(?:\s*,|\s*(?=AS|$))/gi;

// Variable Declaration Patterns
export const DECLARE_PATTERN = /DECLARE\s+(@\w+)\s+([\w\(\),\s]+?)(?:\s*=\s*([^;,\n]+?))?(?:\s*[;,]|\s*(?=$|\n))/gi;

// Dynamic SQL Patterns (CRITICAL for SSRS_Item_Status_Ver5)
export const DYNAMIC_SQL_VARIABLE_PATTERN = /@(SQL\d+|SQL\w+)\s+(?:NVARCHAR|VARCHAR)\s*\([^\)]+\)/gi;
export const DYNAMIC_SQL_ASSIGNMENT_PATTERN = /SET\s+(@SQL\d+)\s*=\s*'([^']+(?:''[^']+)*)'(?:\s*;)?/gi;
export const DYNAMIC_SQL_APPEND_PATTERN = /SET\s+(@SQL\d+)\s*=\s*@SQL\d+\s*\+\s*'([^']+(?:''[^']+)*)'(?:\s*;)?/gi;

// Template Placeholder Patterns (for /*__PLACEHOLDER__*/ style)
export const TEMPLATE_PLACEHOLDER_PATTERN = /\/\*__([A-Z_]+)__\*\//g;
export const REPLACE_OPERATION_PATTERN = /SET\s+@(\w+)\s*=\s*REPLACE\s*\(\s*@\w+\s*,\s*'\/\*__([A-Z_]+)__\*\/'\s*,\s*([^)]+)\)/gi;

// CTE (Common Table Expression) Patterns
export const CTE_PATTERN = /WITH\s+((?:\s*,?\s*\w+\s+AS\s*\([\s\S]*?\)\s*)+?)(?=SELECT|INSERT|UPDATE|DELETE|WITH)/gi;
export const INDIVIDUAL_CTE_PATTERN = /(\w+)\s+AS\s*\(([\s\S]*?)\)(?=\s*,|\s*(?:SELECT|INSERT|UPDATE|DELETE))/gi;

// OPENQUERY Pattern (for linked server queries)
export const OPENQUERY_PATTERN = /OPENQUERY\s*\(\s*\[?([^\]]+)\]?\s*,\s*'((?:[^']|'')+)'\s*\)/gi;

// Table Reference Patterns
export const TABLE_REFERENCE_PATTERN = /(?:FROM|JOIN|INTO|UPDATE)\s+(?:\[?[^\]]+\]?\.)?(\[?[^\s\](),]+\]?)(?:\s+(?:AS\s+)?(\w+))?/gi;

// Procedure Call Pattern
export const EXEC_PATTERN = /(?:EXEC|EXECUTE)\s+(?:\[?[^\]]+\]?\.)?(\[?[^\s\]]+\]?)(?:\s+([^;]+))?/gi;

// Temp Table Patterns
export const TEMP_TABLE_CREATE_PATTERN = /CREATE\s+TABLE\s+(#\w+)\s*\(([\s\S]*?)\)/gi;
export const TEMP_TABLE_REFERENCE_PATTERN = /#\w+/g;

// Control Flow Patterns
export const BEGIN_END_PATTERN = /BEGIN[\s\S]*?END/gi;
export const IF_PATTERN = /IF\s+([\s\S]*?)(?:\s+BEGIN|$)/gi;
export const WHILE_PATTERN = /WHILE\s+([\s\S]*?)(?:\s+BEGIN|$)/gi;

// Error Handling Patterns
export const TRY_CATCH_PATTERN = /BEGIN\s+TRY[\s\S]*?END\s+TRY\s+BEGIN\s+CATCH[\s\S]*?END\s+CATCH/gi;
export const RAISERROR_PATTERN = /(?:RAISERROR|THROW)\s*\(([^)]+)\)/gi;

// Comment Patterns (excluding template placeholders)
export const COMMENT_BLOCK_PATTERN = /\/\*(?!__)[\s\S]*?\*\//g;
export const COMMENT_LINE_PATTERN = /--[^\n]*/g;

// Transaction Patterns
export const TRANSACTION_BEGIN_PATTERN = /BEGIN\s+(?:TRAN|TRANSACTION)(?:\s+(\w+))?/gi;
export const TRANSACTION_COMMIT_PATTERN = /COMMIT\s+(?:TRAN|TRANSACTION)?/gi;
export const TRANSACTION_ROLLBACK_PATTERN = /ROLLBACK\s+(?:TRAN|TRANSACTION)?/gi;

// Date/Time Conversion Patterns (specific to timezone handling)
export const DATETIME_CONVERSION_PATTERN = /(?:CONVERT|CAST)\s*\(\s*(?:DATETIME|DATE|TIME)\s*,\s*([^,)]+)(?:\s*,\s*(\d+))?\s*\)/gi;
export const DATEADD_PATTERN = /DATEADD\s*\(\s*(\w+)\s*,\s*([^,]+)\s*,\s*([^)]+)\s*\)/gi;
export const DATEDIFF_PATTERN = /DATEDIFF\s*\(\s*(\w+)\s*,\s*([^,]+)\s*,\s*([^)]+)\s*\)/gi;

// Aggregation Patterns
export const AGGREGATE_PATTERN = /(?:SUM|COUNT|AVG|MIN|MAX|STRING_AGG)\s*\([^)]+\)/gi;

// Subquery Patterns
export const SUBQUERY_PATTERN = /\([\s\S]*?SELECT[\s\S]*?\)/gi;

/**
 * Extract procedure name from CREATE/ALTER statement
 */
export function extractProcedureName(sql: string): string | null {
  const match = PROCEDURE_PATTERN.exec(sql);
  if (match) {
    return match[1].replace(/[\[\]]/g, ''); // Remove brackets
  }
  return null;
}

/**
 * Extract all CTEs from a WITH clause
 */
export function extractCTEs(sql: string): Array<{ name: string; query: string }> {
  const ctes: Array<{ name: string; query: string }> = [];

  // Find WITH clause
  const withMatch = CTE_PATTERN.exec(sql);
  if (!withMatch) return ctes;

  const withBody = withMatch[1];

  // Extract individual CTEs
  let match;
  const cteRegex = new RegExp(INDIVIDUAL_CTE_PATTERN);
  while ((match = cteRegex.exec(withBody)) !== null) {
    ctes.push({
      name: match[1].trim(),
      query: match[2].trim()
    });
  }

  return ctes;
}

/**
 * Extract template placeholders from dynamic SQL
 */
export function extractTemplatePlaceholders(sql: string): string[] {
  const placeholders: string[] = [];
  let match;

  const regex = new RegExp(TEMPLATE_PLACEHOLDER_PATTERN);
  while ((match = regex.exec(sql)) !== null) {
    if (!placeholders.includes(match[1])) {
      placeholders.push(match[1]);
    }
  }

  return placeholders;
}

/**
 * Extract REPLACE operations for template substitution
 */
export function extractReplaceOperations(sql: string): Array<{
  variable: string;
  placeholder: string;
  replacement: string;
}> {
  const operations: Array<{
    variable: string;
    placeholder: string;
    replacement: string;
  }> = [];

  let match;
  const regex = new RegExp(REPLACE_OPERATION_PATTERN);
  while ((match = regex.exec(sql)) !== null) {
    operations.push({
      variable: match[1],
      placeholder: match[2],
      replacement: match[3].trim()
    });
  }

  return operations;
}

/**
 * Detect if procedure uses dynamic SQL
 */
export function hasDynamicSQL(sql: string): boolean {
  return DYNAMIC_SQL_VARIABLE_PATTERN.test(sql) ||
         /EXEC\s*\(\s*@\w+\s*\)/i.test(sql) ||
         /sp_executesql/i.test(sql);
}

/**
 * Detect if procedure uses OPENQUERY
 */
export function hasOpenQuery(sql: string): boolean {
  return OPENQUERY_PATTERN.test(sql);
}

/**
 * Extract all dynamic SQL variables
 */
export function extractDynamicSQLVariables(sql: string): string[] {
  const variables: string[] = [];
  let match;

  const regex = new RegExp(DYNAMIC_SQL_VARIABLE_PATTERN);
  while ((match = regex.exec(sql)) !== null) {
    if (!variables.includes(match[1])) {
      variables.push(match[1]);
    }
  }

  return variables;
}

/**
 * Detect shift-aware time filtering logic
 */
export function hasShiftAwareLogic(sql: string): boolean {
  return /cross-midnight/i.test(sql) ||
         /@EndTime\s*<=\s*@StartTime/i.test(sql) ||
         /CAST\([^)]+\s+AS\s+TIME\)/i.test(sql);
}

/**
 * Detect UTC timezone conversion logic
 */
export function hasUTCConversion(sql: string): boolean {
  return /@UTC_Offset/i.test(sql) ||
         /GETUTCDATE/i.test(sql) ||
         /UTC.*conversion/i.test(sql) ||
         /timezone/i.test(sql);
}

/**
 * Helper to clean SQL of comments (but preserve template placeholders)
 */
export function removeComments(sql: string): string {
  // Preserve template placeholders
  const placeholders: string[] = [];
  let cleaned = sql.replace(TEMPLATE_PLACEHOLDER_PATTERN, (match) => {
    placeholders.push(match);
    return `__PLACEHOLDER_${placeholders.length - 1}__`;
  });

  // Remove regular comments
  cleaned = cleaned.replace(COMMENT_BLOCK_PATTERN, '');
  cleaned = cleaned.replace(COMMENT_LINE_PATTERN, '');

  // Restore template placeholders
  placeholders.forEach((ph, idx) => {
    cleaned = cleaned.replace(`__PLACEHOLDER_${idx}__`, ph);
  });

  return cleaned;
}
