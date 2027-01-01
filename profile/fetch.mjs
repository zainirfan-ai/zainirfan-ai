import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const configPath = path.join(__dirname, "config.json");
const outDir = path.join(__dirname, "data");
const outPath = path.join(outDir, "github.json");

const token = process.env.GITHUB_TOKEN?.trim();
if (!token) {
  console.log("No GITHUB_TOKEN set; skipping GitHub API fetch. Renderer will use sample data where needed.");
  process.exit(0);
}

const config = JSON.parse(await fs.readFile(configPath, "utf8"));
const username = config.username;

const query = `
query ProfileStats($login: String!) {
  user(login: $login) {
    login
    followers {
      totalCount
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, orderBy: { field: UPDATED_AT, direction: DESC }) {
      totalCount
      nodes {
        name
        stargazerCount
        forkCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
    pullRequests(first: 1) {
      totalCount
    }
    issues(first: 1) {
      totalCount
    }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
        }
      }
    }
  }
}
`;

async function main() {
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": `${username}-profile-cards`,
    },
    body: JSON.stringify({ query, variables: { login: username } }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GitHub GraphQL request failed (${response.status}): ${body}`);
  }

  const json = await response.json();
  if (json.errors?.length) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
  }

  const user = json.data?.user;
  if (!user) {
    throw new Error(`User "${username}" not found in GitHub GraphQL response.`);
  }

  const repos = user.repositories?.nodes ?? [];
  const stars = repos.reduce((sum, repo) => sum + (repo?.stargazerCount ?? 0), 0);

  const languageMap = new Map();
  for (const repo of repos) {
    for (const edge of repo?.languages?.edges ?? []) {
      const name = edge?.node?.name;
      const size = edge?.size ?? 0;
      if (!name || size <= 0) continue;
      const existing = languageMap.get(name) ?? { name, size: 0, color: edge.node.color || "#E1141A" };
      existing.size += size;
      languageMap.set(name, existing);
    }
  }

  const languages = [...languageMap.values()].sort((a, b) => b.size - a.size);
  const totalLangBytes = languages.reduce((sum, lang) => sum + lang.size, 0);

  const calendar = user.contributionsCollection?.contributionCalendar ?? {
    totalContributions: 0,
    weeks: [],
  };

  const commits =
    (user.contributionsCollection?.totalCommitContributions ?? 0) +
    (user.contributionsCollection?.restrictedContributionsCount ?? 0);

  const payload = {
    source: "github",
    fetchedAt: new Date().toISOString(),
    username: user.login,
    stats: {
      commits,
      pullRequests: user.pullRequests?.totalCount ?? 0,
      issues: user.issues?.totalCount ?? 0,
      stars,
      repos: user.repositories?.totalCount ?? repos.length,
      followers: user.followers?.totalCount ?? 0,
    },
    languages: languages.map((lang) => ({
      name: lang.name,
      size: lang.size,
      color: lang.color,
      percentage: totalLangBytes > 0 ? (lang.size / totalLangBytes) * 100 : 0,
    })),
    calendar,
  };

  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(outPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.log(`Saved GitHub data for ${user.login} to ${path.relative(rootDir, outPath)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
