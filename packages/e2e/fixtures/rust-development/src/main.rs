use inventory::sample_invoice;

fn main() {
    let invoice = sample_invoice();
    let subtotal = invoice.subtotal();
    let total = invoice.total(16);
    println!("Rust subtotal: {}", subtotal);
    println!("Rust calculation: {}", total);
}
