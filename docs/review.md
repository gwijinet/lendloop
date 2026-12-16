# Five-minute review guide

Use disposable accounts and fictional listings. Record actual results before claiming the connected setup works.

1. In profile A, list a cordless drill with a distinctive private description. In a signed-out window check the read-only catalog and network response for just name and category. Search and filter by Power tools.
2. In profile B, request today through tomorrow. Check My requests and Incoming requests. In n8n inspect the webhook payload for just an event reference inside the signed envelope. Verify the lender sees the pending event as sent.
3. Approve from A. Check the guest view hides the tool and B sees approval. Confirm B has no owner controls. Return from A and confirm the catalog updates.
4. With a separate admin test account, check All loans and trust a lender. Check an existing and a newly created tool for the badge. Remove a listing with a pending request and verify the decline.
5. For a deterministic overdue demo, use only a disposable Convex development deployment. Create a fresh approved loan, then edit its start and end in the dashboard to two days ago and yesterday in UTC. Run Daily overdue twice. Check that B sees one reminder. Return the item, rerun and verify no further reminder appears.
6. In development only, disable the notification webhook temporarily. Trigger a request, inspect the queued event and restore the workflow before the next retry. Inspect the sent state. For the permanent failure case, leave it disabled through all retries and check the failed state. Restore it afterward.

## Discussion prompts

- Why is an in-app mock safer for this demo? Explain the absent contact data and the difference between recorded and actually read.
- What happens if n8n sends a callback twice, or a lender records a return while the daily batch runs? Show the recheck and indexed lookup in delivery.ts.
- Why can two neighbors request the same day? The owner chooses among pending requests. Only an approval reserves dates. Show the test for inclusive overlap.
- Which features are intentionally small? Explain the single neighborhood, UTC calendar, soft deletion and mock notifications.
- Where was AI used? Code scaffolding, implementation, interface iteration, tests and documentation. Review each part and describe only what you can demonstrate personally.
