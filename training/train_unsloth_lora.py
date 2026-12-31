"""
Unsloth QLoRA fine-tuning script for training a dedicated local Procab coding-prompt
architect model (~1 GB Q4_K_M GGUF) from Qwen2.5-Coder-1.5B-Instruct.

Requirements (Colab T4 16GB or local NVIDIA 8GB+ VRAM):
  pip install "unsloth[colab-new]" datasets trl peft accelerate bitsandbytes
  node training/generate_dataset.mjs
  python training/train_unsloth_lora.py
"""
from pathlib import Path
from datasets import load_dataset
from trl import SFTTrainer
from transformers import TrainingArguments
from unsloth import FastLanguageModel, is_bfloat16_supported

BASE_MODEL = "unsloth/Qwen2.5-Coder-1.5B-Instruct-bnb-4bit"
DATASET_PATH = Path(__file__).parent / "procab_dataset.jsonl"
OUTPUT_DIR = Path(__file__).parent / "procab-lora-out"
GGUF_DIR = Path(__file__).parent / "procab-gguf"


def main() -> None:
    if not DATASET_PATH.exists():
        raise FileNotFoundError(
            f"Missing {DATASET_PATH}. Run `node training/generate_dataset.mjs` first."
        )

    model, tokenizer = FastLanguageModel.from_pretrained(
        model_name=BASE_MODEL,
        max_seq_length=2048,
        dtype=None,
        load_in_4bit=True,
    )

    model = FastLanguageModel.get_peft_model(
        model,
        r=16,
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
        lora_alpha=16,
        lora_dropout=0,
        bias="none",
        use_gradient_checkpointing="unsloth",
        random_state=42,
    )

    dataset = load_dataset("json", data_files=str(DATASET_PATH), split="train")

    def format_chat(batch):
        texts = [
            tokenizer.apply_chat_template(msgs, tokenize=False, add_generation_prompt=False)
            for msgs in batch["messages"]
        ]
        return {"text": texts}

    dataset = dataset.map(format_chat, batched=True)

    trainer = SFTTrainer(
        model=model,
        tokenizer=tokenizer,
        train_dataset=dataset,
        dataset_text_field="text",
        max_seq_length=2048,
        dataset_num_proc=2,
        args=TrainingArguments(
            per_device_train_batch_size=4,
            gradient_accumulation_steps=4,
            warmup_steps=10,
            num_train_epochs=3,
            learning_rate=2e-4,
            fp16=not is_bfloat16_supported(),
            bf16=is_bfloat16_supported(),
            logging_steps=10,
            optim="adamw_8bit",
            weight_decay=0.01,
            lr_scheduler_type="linear",
            seed=42,
            output_dir=str(OUTPUT_DIR),
        ),
    )

    trainer.train()

    # Export quantized GGUF (~1 GB) ready to import directly into Ollama.
    GGUF_DIR.mkdir(parents=True, exist_ok=True)
    model.save_pretrained_gguf(str(GGUF_DIR), tokenizer, quantization_method="q4_k_m")
    print(f"Exported GGUF to {GGUF_DIR}. Next: ollama create procab-coach -f training/Modelfile.procab")


if __name__ == "__main__":
    main()
