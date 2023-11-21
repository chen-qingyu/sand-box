#ifndef SATELLITESIMULATION_H
#define SATELLITESIMULATION_H

#include <QTimer>
#include <QWidget>

namespace Ui {
class SatelliteSimulation;
}

class SatelliteSimulation : public QWidget
{
    Q_OBJECT

public:
    explicit SatelliteSimulation(QWidget *parent = nullptr);
    ~SatelliteSimulation();

private:
    Ui::SatelliteSimulation *ui;

    QTimer *timer_;

private slots:
    void displayPosition();
};

#endif // SATELLITESIMULATION_H
