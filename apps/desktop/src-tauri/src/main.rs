// Bez okna konsoli na Windows w wersji produkcyjnej.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    suflera_lib::run()
}
