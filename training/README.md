# Training a Dedicated Local `procab-coach` Model

Procab supports **two ways** to customize your local Ollama model so it thinks like a senior coding-prompt architect instead of a generic English proofreader:

## Option 1 — Instant Zero-GPU `procab-coach` Modelfile (Recommended)

Click **Build `procab-coach`** inside **Procab → Settings → Ollama**, or run:

```powershell
ollama pull qwen2.5-coder:1.5b
ollama create procab-coach -f training/Modelfile.procab
```

Procab will automatically detect and prefer `procab-coach`, combining it with task-matched few-shot steering and Tier-1 intent grounding.

---

## Option 2 — True Weight Fine-Tuning with Unsloth LoRA → GGUF (Optional)

Bake Procab's entire developer vocabulary and vibe-to-engineering patterns directly into a ~1 GB quantized GGUF model (free Google Colab T4 or local 8 GB+ NVIDIA GPU):

1. **Generate the training dataset locally** from `packages/vocab/*.json` + curated vibe-coding scenarios:
   ```powershell
   node training/generate_dataset.mjs
   ```
   This creates `training/procab_dataset.jsonl` (~250–320 ChatML pairs).

2. **Fine-tune & export GGUF** using Unsloth (takes ~5 minutes on a T4 GPU):
   ```bash
   pip install "unsloth[colab-new]" datasets trl peft accelerate bitsandbytes
   python training/train_unsloth_lora.py
   ```

3. **Import into Ollama** (runs fast on CPU for everyone afterward):
   Edit the `FROM` line in `training/Modelfile.procab` to point to `./procab-gguf/unsloth.Q4_K_M.gguf`, then run:
   ```powershell
   ollama create procab-coach -f training/Modelfile.procab
   ```
