import type { ApiError } from '@datocms/cma-client-node';
import chalk from 'chalk';

/** The functions that give the colors of the text. */
export interface ApiErrorStyle {
  title: (text: string) => string;
  code: (text: string) => string;
  dim: (text: string) => string;
}

// The error goes to stderr, thus the colors follow stderr.
const stderrStyle: ApiErrorStyle = {
  title: chalk.stderr.red.bold,
  code: chalk.stderr.bold,
  dim: chalk.stderr.dim,
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isEmpty = (value: unknown): boolean =>
  (Array.isArray(value) && value.length === 0) ||
  (isRecord(value) && Object.keys(value).length === 0);

/** Gives a value that is not a list or an object as text. */
function scalar(value: unknown): string {
  if (typeof value === 'string' && value !== '' && !value.includes('\n')) {
    return value;
  }

  return Array.isArray(value)
    ? '[]'
    : isRecord(value)
      ? '{}'
      : JSON.stringify(value);
}

/**
 * Gives the lines of a value, as an indented outline: one line for each
 * key, and one line that starts with `-` for each item of a list.
 */
function outline(
  value: unknown,
  indent: string,
  style: ApiErrorStyle,
): string[] {
  const entries: [string, unknown][] = Array.isArray(value)
    ? value.map((item) => ['-', item])
    : Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        `${key}:`,
        item,
      ]);

  return entries.flatMap(([label, item]) => {
    const nested = (Array.isArray(item) || isRecord(item)) && !isEmpty(item);

    return nested
      ? [`${indent}${style.dim(label)}`, ...outline(item, `${indent}  `, style)]
      : [`${indent}${style.dim(label)} ${scalar(item)}`];
  });
}

/**
 * Gives the text of an error of the DatoCMS API for a person: the status,
 * the request, then each error of the response with its code, its details
 * and the address of its documentation.
 *
 * ```
 * API error: 422 Unprocessable Entity
 * POST https://site-api.datocms.com/items
 *
 * INVALID_FIELD
 *   field: title
 *   code: VALIDATION_REQUIRED
 *   https://www.datocms.com/docs/content-management-api/errors#INVALID_FIELD
 * ```
 */
export function formatApiError(
  error: ApiError,
  style: ApiErrorStyle = stderrStyle,
): string {
  const { request, response } = error;

  const lines = [
    style.title(`API error: ${response.status} ${response.statusText}`),
    // The client adds a `?` to an address that has no query.
    `${request.method} ${request.url.replace(/\?$/, '')}`,
  ];

  for (const { attributes } of error.errors) {
    lines.push('', style.code(attributes.code));

    if (!isEmpty(attributes.details) && isRecord(attributes.details)) {
      lines.push(...outline(attributes.details, '  ', style));
    }

    if (attributes.doc_url) {
      lines.push(`  ${style.dim(attributes.doc_url)}`);
    }
  }

  // The response is not a list of errors (a proxy answered, for example):
  // show its body as it is.
  if (error.errors.length === 0 && response.body !== undefined) {
    lines.push(
      '',
      typeof response.body === 'string'
        ? response.body
        : JSON.stringify(response.body, null, 2),
    );
  }

  return lines.join('\n');
}
