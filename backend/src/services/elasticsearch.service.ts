
import dotenv from "dotenv";
import { Client } from "@elastic/elasticsearch";

dotenv.config({
  path: process.env.ENV_FILE ?? "../.env",
});

const node =
  process.env.ELASTICSEARCH_URL ??
  process.env.ES_URL ??
  "http://localhost:9200";

export const elasticsearch = new Client({ node });

export const EMAIL_INDEX = "reachinbox-emails";

export interface EmailSearchDocument {
  emailId: string;
  userId: string;
  campaignId: string;
  senderId: string;
  recipient: string;
  subject: string;
  body: string;
  status: string;
  scheduledAt: string;
  sentAt: string | null;
  createdAt: string;
}


export async function initializeEmailIndex() {
  try {
    await elasticsearch.indices.create({
      index: EMAIL_INDEX,
      mappings: {
        properties: {
          emailId: { type: "keyword" },
          userId: { type: "keyword" },
          campaignId: { type: "keyword" },
          senderId: { type: "keyword" },
          recipient: {
            type: "text",
            fields: {
              keyword: { type: "keyword" },
            },
          },
          subject: { type: "text" },
          body: { type: "text" },
          status: { type: "keyword" },
          scheduledAt: { type: "date" },
          sentAt: { type: "date" },
          createdAt: { type: "date" },
        },
      },
    });

    console.log(`Elasticsearch index created: ${EMAIL_INDEX}`);
  } catch (error) {
    const meta = error as {
      meta?: {
        statusCode?: number;
        body?: {
          error?: {
            type?: string;
          };
        };
      };
    };

    if (
      meta.meta?.statusCode === 400 &&
      meta.meta.body?.error?.type === "resource_already_exists_exception"
    ) {
      console.log(`Elasticsearch index already exists: ${EMAIL_INDEX}`);
      return;
    }

    throw error;
  }
}


export async function indexEmail(
  document: EmailSearchDocument
) {
  await elasticsearch.index({
    index: EMAIL_INDEX,
    id: document.emailId,
    document,
  });
}

export async function searchEmails(
  userId: string,
  query: string,
  page = 1,
  limit = 20
) {
  const result = await elasticsearch.search<EmailSearchDocument>({
    index: EMAIL_INDEX,
    from: (page - 1) * limit,
    size: limit,
    query: {
      bool: {
        filter: [
          {
            term: {
              userId,
            },
          },
        ],
        must: [
          {
            multi_match: {
              query,
              fields: [
                "recipient",
                "subject",
                "body",
              ],
              type: "best_fields",
              fuzziness: "AUTO",
            },
          },
        ],
      },
    },
    sort: [
      {
        createdAt: {
          order: "desc",
        },
      },
    ],
  });

  return {
    total: result.hits.total && typeof result.hits.total === "object"
      ? result.hits.total.value
      : result.hits.total ?? 0,
    page,
    limit,
    results: result.hits.hits.map((hit) => hit._source),
  };
}
