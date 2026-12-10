use crate::models::Invoice;

pub fn describe(invoice: &Invoice) -> String {
    let customer = &invoice.customer;

    format!("{customer}")
}
