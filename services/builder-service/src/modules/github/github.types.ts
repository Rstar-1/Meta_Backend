export interface GithubOverviewQuery {
  owner?: string;
  repo?: string;
  per_page?: string | number;
  projectId?: string;
}

export interface GithubReposQuery {
  owner?: string;
  page?: string | number;
  per_page?: string | number;
  type?: string;
  projectId?: string;
}

export interface GithubRepoActivityQuery {
  page?: string | number;
  per_page?: string | number;
  sha?: string;
  branch?: string;
  state?: string;
}

export interface GithubRepoRecord {
  id?: number | string;
  name?: string;
  full_name?: string;
  private?: boolean;
  archived?: boolean;
  language?: string | null;
  stargazers_count?: number;
  forks_count?: number;
  open_issues_count?: number;
  watchers_count?: number;
  default_branch?: string;
  has_issues?: boolean;
  html_url?: string;
  updated_at?: string;
  pushed_at?: string;
  owner?: {
    login?: string;
    avatar_url?: string;
  };
  [key: string]: unknown;
}

export interface GithubSectionResult<T> {
  ok: boolean;
  data: T;
  error?: string;
}
