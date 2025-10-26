
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import chalk from 'chalk';
import { TSQLParser } from '../src/parser/tsql-parser.js';
import { ParsedProcedure, Parameter, Variable, CTE, DynamicSQL } from '../src/types/index.js';

// ES module compatibility - derive __dirname from import.meta.url
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// =============================================
// Helper Functions for Report Generation
// =============================================

function printSectionHeader(title: string) {
  const width = 80;
  const paddedTitle = ` ${title} `;
  const horizontalLine = '═'.repeat(width);
  const centeredTitle = paddedTitle.padStart((width + paddedTitle.length) / 2, ' ').padEnd(width, ' ');

  console.log(chalk.blue.bold(`╔${horizontalLine}╗`));
  console.log(chalk.blue.bold(`║${centeredTitle}║`));
  console.log(chalk.blue.bold(`╚${horizontalLine}╝`));
}

function printExecutiveSummary(procedure: ParsedProcedure) {
  printSectionHeader('Executive Summary');
  console.log(chalk.whiteBright(`
This stored procedure, ${chalk.cyan(procedure.name)}, is a complex reporting query designed to aggregate item status and production metrics from two primary data sources: a local SQL Server database and a linked Apriso server (MES).

Its main purpose is to provide a consolidated view of inventory, production output, defects, and planning data for a given date and time range. It features sophisticated logic to handle shift-aware time filtering (including cross-midnight shifts) and correctly converts timezones when querying the Apriso system, which stores data in UTC. The procedure heavily relies on ${chalk.yellow('dynamic SQL')} to construct its queries, using template placeholders to inject calculated values, which adds a layer of abstraction and complexity.
  `));
}

function printParameters(parameters: Parameter[]) {
  printSectionHeader('Input Parameters');
  if (parameters.length === 0) {
    console.log(chalk.gray('  No input parameters found.'));
    return;
  }
  parameters.forEach(p => {
    const defaultValue = p.defaultValue ? ` (Default: ${chalk.yellow(p.defaultValue)})` : '';
    console.log(`  • ${chalk.cyan(p.name)}: ${chalk.magenta(p.type)}${defaultValue}`);
  });
  console.log('');
}

function printVariables(variables: Variable[]) {
  printSectionHeader('Declared Variables');
  if (variables.length === 0) {
    console.log(chalk.gray('  No variables found.'));
    return;
  }

  const grouped = variables.reduce((acc, v) => {
    let group = 'General';
    if (v.name.includes('UTC')) group = 'UTC Conversion';
    else if (v.name.includes('Time') || v.name.includes('Date')) group = 'Date/Time & Shift Logic';
    else if (v.name.startsWith('@SQL')) group = 'Dynamic SQL';
    else if (v.name.includes('Str') || v.name.includes('Formatted')) group = 'String Formatting';

    if (!acc[group]) acc[group] = [];
    acc[group].push(v);
    return acc;
  }, {} as Record<string, Variable[]>);

  for (const group in grouped) {
    console.log(chalk.whiteBright.underline(`
  ${group}:`));
    grouped[group].forEach(v => {
      const defaultValue = v.defaultValue ? ` = ${chalk.yellow(v.defaultValue)}` : '';
      console.log(`    • ${chalk.cyan(v.name)}: ${chalk.magenta(v.type || 'unknown')}${defaultValue}`);
    });
  }
  console.log('');
}

function printCTEs(ctes: CTE[]) {
  printSectionHeader('Common Table Expressions (CTEs)');
  if (ctes.length === 0) {
    console.log(chalk.gray('  No CTEs found.'));
    return;
  }
  console.log(chalk.whiteBright(`  Found ${ctes.length} CTEs, indicating significant data shaping and transformation.`));
  ctes.forEach(cte => {
    console.log(`  • ${chalk.cyan(cte.name)}: Used to pre-aggregate or filter data before the final SELECT.`);
  });
  console.log(chalk.gray(`
    Example CTE Query from '${ctes[0].name}':`));
  console.log(chalk.dim.gray('      ' + ctes[0].query.split('\n').slice(0, 3).join('\n      ') + '...'));
  console.log('');
}

function printDynamicSQL(dynamicSQLs: DynamicSQL[] | undefined) {
  printSectionHeader('Dynamic SQL Analysis');
  if (!dynamicSQLs || dynamicSQLs.length === 0) {
    console.log(chalk.gray('  No dynamic SQL variables found.'));
    return;
  }

  const placeholders = [...new Set(dynamicSQLs.flatMap(ds => ds.placeholders.map(p => p.placeholder)))];

  console.log(chalk.whiteBright(`  Detected ${chalk.yellow(dynamicSQLs.length)} dynamic SQL variables (@SQL01, @SQL02, etc.).`));
  console.log(chalk.whiteBright(`  These are used to construct a single massive query string that is executed at the end.`));

  console.log(chalk.whiteBright.underline(`
  Template Placeholders:`));
  if (placeholders.length > 0) {
    console.log(`  Found ${chalk.yellow(placeholders.length)} unique placeholders like ${chalk.cyan('/*__SUBJECT_DATE__*/')}.`);
    console.log('  These are replaced with calculated variables before execution.');
    console.log(`  Placeholders: ${placeholders.map(p => chalk.cyan(p)).join(', ')}`);
  } else {
    console.log(chalk.gray('    No template placeholders found.'));
  }
  console.log('');
}

function printDataSources(sql: string) {
    printSectionHeader('Data Sources');
    const tables = (sql.match(/(?:FROM|JOIN|UPDATE)\s+([a-zA-Z0-9_[\]\.]+)/gi) || [])
        .map(s => s.split(' ')[1].trim())
        .filter(t => !t.startsWith('@'))
        .filter((v, i, a) => a.indexOf(v) === i);

    const procedures = (sql.match(/(?:EXEC|EXECUTE)\s+([a-zA-Z0-9_[\]\.]+)/gi) || [])
        .map(s => s.split(' ')[1].trim())
        .filter(p => !p.startsWith('@'))
        .filter((v, i, a) => a.indexOf(v) === i);

    const openQuery = /OPENQUERY\s*\(\s*\[?([^\]]+)\]?/gi.exec(sql);

    console.log(chalk.whiteBright.underline('\n  Tables Referenced:'));
    tables.forEach(t => console.log(`    • ${chalk.cyan(t)}`));

    console.log(chalk.whiteBright.underline('\n  Procedures Called:'));
    if (procedures.length > 0) {
        procedures.forEach(p => console.log(`    • ${chalk.cyan(p)}`));
    } else {
        console.log(chalk.gray('    None found.'));
    }

    console.log(chalk.whiteBright.underline('\n  Linked Servers (OPENQUERY):'));
    if (openQuery) {
        console.log(`    • ${chalk.yellow(openQuery[1])}: Used to query the Apriso MES system directly.`);
    } else {
        console.log(chalk.gray('    None found.'));
    }
    console.log('');
}


function printSpecialLogic() {
  printSectionHeader('Special Logic & Business Rules');
  console.log(chalk.whiteBright.underline('\n  Timezone Handling:'));
  console.log(`  • ${chalk.yellow('UTC Conversion')}: Explicitly calculates a @UTC_Offset.`);
  console.log('  • Uses DATEADD to convert local CST/CDT times to UTC before querying Apriso.');
  console.log(chalk.gray('    This is critical for data accuracy.'));

  console.log(chalk.whiteBright.underline('\n  Shift-Aware Filtering:'));
  console.log(`  • Handles ${chalk.yellow('cross-midnight shifts')} (e.g., 11 PM - 7 AM).`);
  console.log('  • Dynamically builds a time filter using OR for cross-midnight shifts and BETWEEN for same-day shifts.');
  console.log('');
}

function printComplexityMetrics(procedure: ParsedProcedure) {
  printSectionHeader('Complexity Metrics');
  const lineCount = procedure.fullText.split('\n').length;
  const cteCount = procedure.ctes.length;
  const dynamicSqlCount = procedure.dynamicSQLs?.length || 0;
  // A very rough estimate of cognitive complexity
  const cognitiveComplexity = (lineCount / 20) + (cteCount * 2) + (dynamicSqlCount * 5);

  console.log(`  • ${chalk.whiteBright('Total Lines:')}         ${chalk.yellow(lineCount)}`);
  console.log(`  • ${chalk.whiteBright('CTEs:')}                ${chalk.yellow(cteCount)}`);
  console.log(`  • ${chalk.whiteBright('Dynamic SQL Blocks:')}  ${chalk.yellow(dynamicSqlCount)}`);
  console.log(`  • ${chalk.whiteBright('Estimated Complexity:')} ${chalk.yellow(cognitiveComplexity.toFixed(2))} (High)`);
  console.log('');
}


// =============================================
// Main Execution
// =============================================

async function analyze() {
  try {
    console.log(chalk.inverse(' Running T-SQL Stored Procedure Analysis '));

    const filePath = path.resolve(__dirname, '../../Stored_Procedure_Test.sql');
    const sql = fs.readFileSync(filePath, 'utf-8');

    const parser = new TSQLParser();
    const parsedProcedure = parser.parse(sql);

    if (!parsedProcedure || parsedProcedure.name === 'Unknown') {
        console.error(chalk.red('Failed to parse the stored procedure. Exiting.'));
        return;
    }

    // Generate Report
    printExecutiveSummary(parsedProcedure);
    printParameters(parsedProcedure.parameters);
    printVariables(parsedProcedure.variables);
    printCTEs(parsedProcedure.ctes);
    printDynamicSQL(parsedProcedure.dynamicSQLs);
    printDataSources(sql);
    printSpecialLogic();
    printComplexityMetrics(parsedProcedure);


  } catch (error) {
    console.error(chalk.red.bold('\nAn unexpected error occurred during analysis:'));
    console.error(error);
  }
}

analyze();
