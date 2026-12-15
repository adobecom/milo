const tag = (name, parent, children) => ({
  name,
  title: name,
  path: `/content/cq:tags/caas/${parent ? `${parent}/` : ''}${name}`,
  tagID: `caas:${parent ? `${parent}/` : ''}${name}`,
  ...(children && { tags: children }),
});

export default {
  namespaces: {
    caas: {
      tags: {
        'content-type': tag('content-type', '', {
          article: tag('article', 'content-type'),
          'customer-blog': tag('customer-blog', 'content-type'),
        }),
        industry: tag('industry', '', { automotive: tag('automotive', 'industry') }),
        topic: tag('topic', '', { creativity: tag('creativity', 'topic') }),
      },
    },
  },
};
