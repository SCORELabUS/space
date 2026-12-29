# Feature evaluation

Starting with SPACE 1.10, a BOOLEAN feature without an applicable expression can
grant access. Review existing subscriptions before upgrading if you relied on
the old denial. SPACE computes the rule at evaluation time for existing and new
pricings without changing stored YAML or contracts.

Individual evaluations, bulk evaluations and pricing tokens use the same rule.
With `server=true`, SPACE tries `serverExpression`, then `expression`, then
inference. Otherwise it tries `expression`, then inference. Blank strings count
as absent. A supplied expression replaces the entire inferred rule.

The subscription must include the feature through its plan or add-ons. Every
NUMERIC limit whose `linkedFeatures` contains the feature and which has a
`period` or `trackable: true` must have remaining capacity. For example,

```js
pricingContext['features']['pomodoroTimer'] && subscriptionContext['maxPomodoroTimers'] < pricingContext['usageLimits']['maxPomodoroTimers']
```

SPACE prefixes keys with the service name after inference. Untracked limits
have no consumption counter and are ignored. An expected consumption is
still checked atomically against the effective limits including extensions.

TEXT and NUMERIC features require an explicit decision rule. SPACE also skips
inference for names containing single quotes, backslashes or line breaks.
Without a usable rule these features return `PARSE_ERROR` individually and
are omitted from bulk results and tokens. Previously issued tokens remain
valid until expiry. Request fresh tokens to see the new decisions.
