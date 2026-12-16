# TokenWise Project Retrospective

## 1. What Went Well?

The development of TokenWise helped me understand how a full-stack application connects a frontend, backend, and cost calculation engine. I successfully built a React and TypeScript interface and connected it to an Express API.

One important achievement was implementing multi-workload calculations instead of limiting the application to a single workload. Users can enter different workloads and view combined cost estimates and potential savings.

I also implemented model selection, workload parsing, inferred-field indicators, calculation history, and PDF export. Testing these features helped identify integration issues and improve the overall workflow.

The project also improved my understanding of API communication, TypeScript data structures, input validation, and frontend state management.

## 2. What Did Not Go as Planned?

Some implementation and integration tasks required more debugging than expected. In particular, frontend and backend changes sometimes affected previously working functionality.

A backend replacement caused the interface to turn black after clicking Calculate. I restored the original backend from a backup and verified that the production build succeeded and the calculator worked again.

This experience showed that a successful frontend build does not necessarily prove that the backend and frontend work correctly together.

Another limitation is that the configured model pricing and optimization assumptions are illustrative. They require verification before the application can be used for real financial decisions.

## 3. What Did I Learn?

I learned the importance of making small, testable changes rather than replacing large sections of working code without checking compatibility.

I also learned that API response formats are an important contract between frontend and backend. Changing response fields can break components even when the backend itself starts successfully.

The project improved my understanding of token-based pricing calculations, REST APIs, workload validation, model catalogues, and cost optimization logic.

I also learned that AI should not automatically control deterministic financial calculations. Natural-language processing can help convert user descriptions into structured data, while validated application logic should perform the actual calculations.

## 4. What Would I Do Differently?

I would begin by documenting API request and response structures before implementing the frontend and backend independently.

I would also create automated unit tests for input costs, output costs, combined costs, model selection, and optimization calculations earlier in development.

I would verify model pricing against official provider sources and clearly distinguish confirmed pricing from assumptions.

For future changes, I would use smaller commits, maintain backups, run the production build, start the backend, and test the affected user workflow before continuing.

## 5. What Are the Next Steps?

The next priority is completing and verifying the remaining assignment requirements.

I would add automated cost-engine tests, validate AI-generated workload data, and improve the documentation with accurate implementation details.

I would also investigate persistent storage, lead capture, transactional email, shareable result URLs, and privacy-safe sharing.

After the core requirements are implemented, I would deploy the application, test it on mobile devices, and measure Lighthouse performance, accessibility, and best-practice scores.

Finally, I would collect feedback from three genuine potential users and use their feedback to prioritize improvements. The goal is to move TokenWise from a working prototype toward a reliable and useful product.
