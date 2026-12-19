const noComments = {
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          context.report({ loc: comment.loc, message: 'Use descriptive names instead of comments.' })
        }
      },
    }
  },
}

export default { meta: { name: "project" }, rules: { "no-comments": noComments } }
