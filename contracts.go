// Package contracts has the event schemas and the shared API parts of the ECM services, for their tests.
package contracts

import "embed"

// Files has the folders of this repo, for example events/pricing/pricing.dev.pinged.schema.json.
//
//go:embed events openapi
var Files embed.FS
