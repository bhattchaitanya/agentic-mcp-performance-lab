import {
  constantConcurrentUsers,
  getParameter,
  global,
  jsonPath,
  scenario,
  simulation,
  StringBody,
} from "@gatling.io/core";
import { http, status } from "@gatling.io/http";

const journeys = [
  "straight_through",
  "duplicate_invoice",
  "missing_po",
  "approval_required",
  "scheduled_date",
];
let nextSeed = 10_000;

export default simulation((setUp) => {
  const baseUrl = getParameter("baseUrl", "http://127.0.0.1:8080");
  const users = Number(getParameter("users", "10"));
  const duration = Number(getParameter("duration", "180"));
  const protocol = http
    .baseUrl(baseUrl)
    .acceptHeader("application/json")
    .contentTypeHeader("application/json")
    .userAgentHeader("Gatling-local-agentic-lab/1.0");

  const workflow = scenario("Independent vendor-payment journey")
    .exec((session) => {
      const seed = nextSeed++;
      return session
        .set("seed", seed)
        .set("journey", journeys[seed % journeys.length])
        .set("promptVariant", seed % 2 === 0 ? "baseline" : "optimized");
    })
    // The random pause prevents the ten closed-model users from marching in lockstep.
    .pause(1, 3)
    .exec(
      http("End-to-end agentic workflow")
        .post("/workflow")
        .body(
          StringBody((session) =>
            JSON.stringify({
              journey: session.get("journey"),
              promptVariant: session.get("promptVariant"),
              seed: session.get("seed"),
            }),
          ),
        )
        .check(status().is(200), jsonPath("$.correct").is("true")),
    );

  setUp(
    workflow.injectClosed(constantConcurrentUsers(users).during(duration)),
  )
    .protocols(protocol)
    .assertions(
      global().successfulRequests().percent().gt(95),
      global().responseTime().percentile3().lt(45_000),
    );
});
