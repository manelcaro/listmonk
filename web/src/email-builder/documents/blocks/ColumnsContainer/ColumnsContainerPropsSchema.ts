import { z } from 'zod';

import { ColumnsContainerPropsSchema as BaseColumnsContainerPropsSchema } from '@manelcaro/email-builder-js';

const baseProps = BaseColumnsContainerPropsSchema.shape.props.unwrap().unwrap();

const ColumnsContainerPropsSchema = BaseColumnsContainerPropsSchema.extend({
  props: baseProps
    .extend({
      columns: z.tuple([
        z.object({ childrenIds: z.array(z.string()) }),
        z.object({ childrenIds: z.array(z.string()) }),
        z.object({ childrenIds: z.array(z.string()) }),
      ]),
    })
    .optional()
    .nullable(),
});

export type ColumnsContainerProps = z.infer<typeof ColumnsContainerPropsSchema>;
export default ColumnsContainerPropsSchema;
