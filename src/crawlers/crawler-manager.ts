/**
 * Crawler Manager for Multi-Source Code Learning
 *
 * Supports crawling from:
 * - GitHub repositories
 * - StackOverflow questions/answers
 * - GitLab repositories
 */

import { UnifiedVectorStorage } from '../storage/UnifiedVectorStorage.js';

export interface CrawlerConfig {
  source: 'github' | 'stackoverflow' | 'gitlab';
  topics: string[];
  maxFiles?: number;
  githubToken?: string;
  gitlabToken?: string;
}

export interface CrawlResult {
  filesIndexed: number;
  errors: string[];
  source: string;
  topics: string[];
}

export interface FileContent {
  name: string;
  path: string;
  content: string;
  source: string;
  url: string;
}

/**
 * Crawl and index code from configured sources
 */
export async function crawlAndIndex(
  config: CrawlerConfig,
  storage: UnifiedVectorStorage
): Promise<CrawlResult> {
  const result: CrawlResult = {
    filesIndexed: 0,
    errors: [],
    source: config.source,
    topics: config.topics
  };

  try {
    let files: FileContent[] = [];

    switch (config.source) {
      case 'github':
        files = await crawlGitHub(config);
        break;
      case 'stackoverflow':
        files = await crawlStackOverflow(config);
        break;
      case 'gitlab':
        files = await crawlGitLab(config);
        break;
      default:
        throw new Error(`Unsupported source: ${config.source}`);
    }

    // Index each file
    for (const file of files) {
      try {
        await indexFile(file, storage);
        result.filesIndexed++;
      } catch (error) {
        result.errors.push(`Failed to index ${file.path}: ${error}`);
      }
    }
  } catch (error) {
    result.errors.push(`Crawl failed: ${error}`);
  }

  return result;
}

/**
 * Crawl GitHub for code files
 */
async function crawlGitHub(config: CrawlerConfig): Promise<FileContent[]> {
  const files: FileContent[] = [];
  const maxFiles = config.maxFiles || 10;

  for (const topic of config.topics) {
    try {
      // Search GitHub for repositories with the topic
      const searchUrl = `https://api.github.com/search/repositories?q=${encodeURIComponent(topic)}&sort=stars&order=desc&per_page=5`;

      const headers: Record<string, string> = {
        'Accept': 'application/vnd.github.v3+json',
        'User-Agent': 'SQL-Context-Auto-Learner'
      };

      if (config.githubToken) {
        headers['Authorization'] = `token ${config.githubToken}`;
      }

      const searchResponse = await fetch(searchUrl, { headers });

      if (!searchResponse.ok) {
        throw new Error(`GitHub API error: ${searchResponse.status} ${searchResponse.statusText}`);
      }

      const searchData: any = await searchResponse.json();
      const repos = searchData.items || [];

      // For each repo, get SQL files
      for (const repo of repos.slice(0, 3)) {
        if (files.length >= maxFiles) break;

        const contentsUrl = `https://api.github.com/repos/${repo.full_name}/contents`;
        const contentsResponse = await fetch(contentsUrl, { headers });

        if (!contentsResponse.ok) continue;

        const contents: any = await contentsResponse.json();

        // Look for SQL files
        for (const item of contents) {
          if (files.length >= maxFiles) break;

          if (item.type === 'file' && item.name.endsWith('.sql')) {
            try {
              const fileResponse = await fetch(item.download_url);
              const content = await fileResponse.text();

              files.push({
                name: item.name,
                path: `${repo.full_name}/${item.path}`,
                content,
                source: 'github',
                url: item.html_url
              });
            } catch (error) {
              console.error(`Failed to fetch ${item.name}:`, error);
            }
          }
        }

        // Rate limiting - wait 1 second between repos
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    } catch (error) {
      console.error(`Failed to crawl GitHub for topic ${topic}:`, error);
    }
  }

  return files;
}

/**
 * Crawl StackOverflow for SQL code snippets
 */
async function crawlStackOverflow(config: CrawlerConfig): Promise<FileContent[]> {
  const files: FileContent[] = [];
  const maxFiles = config.maxFiles || 10;

  for (const topic of config.topics) {
    try {
      // Search StackOverflow API
      const searchUrl = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=votes&tagged=${encodeURIComponent(topic)}&filter=withbody&site=stackoverflow&pagesize=5`;

      const response = await fetch(searchUrl);

      if (!response.ok) {
        throw new Error(`StackOverflow API error: ${response.status}`);
      }

      const data: any = await response.json();
      const questions = data.items || [];

      for (const question of questions) {
        if (files.length >= maxFiles) break;

        // Extract code blocks from body
        const codeBlocks = extractCodeBlocks(question.body);

        if (codeBlocks.length > 0) {
          const content = codeBlocks.join('\n\n-- ===== Next Code Block =====\n\n');

          files.push({
            name: `stackoverflow_${question.question_id}.sql`,
            path: `stackoverflow/${topic}/${question.question_id}`,
            content,
            source: 'stackoverflow',
            url: question.link
          });
        }
      }

      // Rate limiting - StackOverflow has strict limits
      await new Promise(resolve => setTimeout(resolve, 2000));
    } catch (error) {
      console.error(`Failed to crawl StackOverflow for topic ${topic}:`, error);
    }
  }

  return files;
}

/**
 * Crawl GitLab for code files
 */
async function crawlGitLab(config: CrawlerConfig): Promise<FileContent[]> {
  const files: FileContent[] = [];
  const maxFiles = config.maxFiles || 10;

  for (const topic of config.topics) {
    try {
      const searchUrl = `https://gitlab.com/api/v4/projects?search=${encodeURIComponent(topic)}&order_by=stars&per_page=5`;

      const headers: Record<string, string> = {
        'Content-Type': 'application/json'
      };

      if (config.gitlabToken) {
        headers['PRIVATE-TOKEN'] = config.gitlabToken;
      }

      const searchResponse = await fetch(searchUrl, { headers });

      if (!searchResponse.ok) {
        throw new Error(`GitLab API error: ${searchResponse.status}`);
      }

      const projects: any = await searchResponse.json();

      for (const project of projects.slice(0, 3)) {
        if (files.length >= maxFiles) break;

        const treeUrl = `https://gitlab.com/api/v4/projects/${project.id}/repository/tree`;
        const treeResponse = await fetch(treeUrl, { headers });

        if (!treeResponse.ok) continue;

        const tree: any = await treeResponse.json();

        for (const item of tree) {
          if (files.length >= maxFiles) break;

          if (item.type === 'blob' && item.name.endsWith('.sql')) {
            try {
              const fileUrl = `https://gitlab.com/api/v4/projects/${project.id}/repository/files/${encodeURIComponent(item.path)}/raw?ref=main`;
              const fileResponse = await fetch(fileUrl, { headers });
              const content = await fileResponse.text();

              files.push({
                name: item.name,
                path: `${project.path_with_namespace}/${item.path}`,
                content,
                source: 'gitlab',
                url: `${project.web_url}/-/blob/main/${item.path}`
              });
            } catch (error) {
              console.error(`Failed to fetch ${item.name}:`, error);
            }
          }
        }

        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    } catch (error) {
      console.error(`Failed to crawl GitLab for topic ${topic}:`, error);
    }
  }

  return files;
}

/**
 * Extract code blocks from HTML content
 */
function extractCodeBlocks(html: string): string[] {
  const codeBlocks: string[] = [];
  const codeRegex = /<code>([\s\S]*?)<\/code>/g;

  let match;
  while ((match = codeRegex.exec(html)) !== null) {
    const code = match[1]
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .trim();

    // Only include SQL-like code
    if (code.toLowerCase().includes('select') ||
        code.toLowerCase().includes('create') ||
        code.toLowerCase().includes('insert') ||
        code.toLowerCase().includes('update')) {
      codeBlocks.push(code);
    }
  }

  return codeBlocks;
}

/**
 * Index a file into the vector storage
 */
async function indexFile(file: FileContent, _storage: UnifiedVectorStorage): Promise<void> {
  // For now, this is a placeholder
  // In a real implementation, you would:
  // 1. Parse the SQL file
  // 2. Extract procedures, sections, etc.
  // 3. Create chunks
  // 4. Store in the vector database

  console.log(`Indexing file: ${file.path} (${file.content.length} chars)`);

  // TODO: Implement actual indexing logic based on your existing parser
  // This would integrate with the procedure parser and chunking logic
}
