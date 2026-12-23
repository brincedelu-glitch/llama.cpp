#pragma once

// separate from ggml-backend.h, so that a change here does not rebuild everything

#include "ggml-backend.h"

#ifdef __cplusplus
extern "C" {
#endif

// let two backends of the same meta device compute consecutive graphs as lanes: each lane runs on its own streams,
// and a subgraph waits for the subgraphs of the other lane that last touched the same state tensors (KV cache,
// recurrent state), so the AllReduce of one lane overlaps with the compute of the other. The graphs must not
// share intermediate buffers (one scheduler per lane). Returns false if a device has no events.
GGML_API bool ggml_backend_meta_share_lanes(ggml_backend_t meta_backend_a, ggml_backend_t meta_backend_b);

// With hold, a graph is only launched up to its first `lead` subgraphs. The rest is launched together with the next graph
// of the other lane, subgraph by subgraph, or when its backend is synchronized.
GGML_API void ggml_backend_meta_lanes_hold(ggml_backend_t meta_backend, bool hold, size_t lead);

#ifdef __cplusplus
}
#endif
