import { z } from 'zod';

export const shortenRequestSchema = z.object({
  url: z
    .string({ required_error: 'url is required' })
    .url('url must be a well-formed absolute URL')
    .refine((v) => /^https?:\/\//i.test(v), {
      message: 'url must use the http or https scheme',
    }),
});

export type ShortenRequest = z.infer<typeof shortenRequestSchema>;
