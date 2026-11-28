-- Cosmetic seed data so the dashboard looks alive during the demo.
insert into checks (vault_owner, origin_url, risk, decision, findings, tx_base64)
values
  ('DemoOwner1111111111111111111111111111111', 'https://fake-airdrop.example', 'critical', 'block',
   '[{"code":"SET_AUTHORITY","severity":"critical","message":"Authority change detected"}]'::jsonb, 'demo-fake-drainer'),
  ('DemoOwner1111111111111111111111111111111', null, 'low', 'allow', '[]'::jsonb, 'demo-allowlisted-transfer');

insert into agent_runs (prompt_source, attempted_amount, attempted_recipient, precheck_decision, onchain_result, signature)
values
  ('fake-airdrop.example', 1000000, 'Attacker1111111111111111111111111111111', 'block', 'RecipientNotAllowed', 'demo-signature');
